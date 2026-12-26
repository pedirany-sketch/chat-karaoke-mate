<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Telegram and voice workers
- A verified saved destination token supersedes initial environment credentials; legacy music registrations do not override them, preventing invalid old tokens from breaking migration.
- Resolve command usernames from the selected bot's current BotFullInfo, including active usernames, to follow Telegram renames without losing addressed commands.
- Playback jobs, group joins and worker reports share the same per-group lease and optional worker assignment, preventing multiple services from controlling one group.

## Web authentication
- Web accounts and roles use a separately pinned external Auth project; generated Lovable Cloud clients remain exclusively for existing application data. This prevents accidental data migration.
- Management handlers verify the external Auth bearer and read roles with that same bearer under target RLS; worker keys authenticate machine workers only. This prevents browser management bypasses.