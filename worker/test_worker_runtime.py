import asyncio
import unittest
from worker_runtime import WorkerHealth, dispatch_groups


class RuntimeTests(unittest.TestCase):
    def test_health_requires_recent_successful_poll(self):
        health = WorkerHealth()
        self.assertFalse(health.ready())
        health.record_poll()
        self.assertTrue(health.ready(health.last_poll + 2))
        self.assertFalse(health.ready(health.last_poll + 91))

    def test_failed_group_does_not_block_another_group(self):
        async def check():
            visited = []
            async def handler(job):
                if job == 1:
                    raise RuntimeError("failed group")
                visited.append(job)
            results = await dispatch_groups([1, 2], handler)
            self.assertIsInstance(results[0], RuntimeError)
            self.assertEqual(visited, [2])
        asyncio.run(check())

    def test_groups_run_concurrently(self):
        async def check():
            joined = asyncio.Event()
            async def handler(job):
                if job == 1:
                    await joined.wait()
                else:
                    joined.set()
                return job
            self.assertEqual(await asyncio.wait_for(dispatch_groups([1, 2], handler), 1), [1, 2])
        asyncio.run(check())