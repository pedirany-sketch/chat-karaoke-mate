import asyncio
import unittest
from worker_runtime import GroupLockRegistry, WorkerHealth, dispatch_groups


class RuntimeTests(unittest.TestCase):
    def test_liveness_is_independent_from_readiness(self):
        health = WorkerHealth()
        self.assertTrue(health.live())
        self.assertFalse(health.ready())
        health.record_poll()
        self.assertTrue(health.ready(health.last_poll + 2))
        self.assertFalse(health.ready(health.last_poll + 91))

    def test_group_lock_registry_reuses_one_lock_per_chat(self):
        locks = GroupLockRegistry()
        self.assertIs(locks.for_chat(-1001), locks.for_chat(-1001))
        self.assertIsNot(locks.for_chat(-1001), locks.for_chat(-1002))

    def test_same_chat_operations_are_serialized(self):
        async def check():
            locks = GroupLockRegistry()
            entered = []
            async def operation(label):
                async with locks.for_chat(-1001):
                    entered.append(label + "-start")
                    await asyncio.sleep(0.01)
                    entered.append(label + "-end")
            await asyncio.gather(operation("a"), operation("b"))
            self.assertEqual(entered, ["a-start", "a-end", "b-start", "b-end"])
        asyncio.run(check())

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