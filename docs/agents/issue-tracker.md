# GitHub issue tracker

Issues and specs live in `circleismyfavshape/suaraplan-govvy-J5`.
Use `--repo circleismyfavshape/suaraplan-govvy-J5` with the `gh issue` commands below.

## Issue operations

- Publish with `gh issue create --title "<title>" --body-file <file>`.
- Read with `gh issue view <number> --json number,title,body,labels,comments`.
- List with `gh issue list --json number,title,body,labels,comments`, using `--state` and `--label` filters as needed.
- Change labels with `gh issue edit <number> --add-label <label>` or `--remove-label <label>`.
- Comment with `gh issue comment <number> --body-file <file>`.
- To close an issue, post the explanation first, then run `gh issue close <number>`.

## Issue relationships

- Link a child during creation with `gh issue create --parent <parent>` or afterward with `gh issue edit <parent> --add-sub-issue <child>`.
  If sub-issues are unavailable, include `Part of #<parent>` near the top of the child body.
- Set blockers during creation with `gh issue create --blocked-by <number>,<number>` or afterward with `gh issue edit <child> --add-blocked-by <blocker>`.
  If dependencies are unavailable, include `Blocked by: #<number>` near the top of the child body.
- Count open blockers with `gh issue view <number> --json blockedBy --jq '[.blockedBy.nodes[] | select(.state == "OPEN")] | length'`.
  In the issue-body fallback, check the state of each referenced blocker.
  Start a ticket when all its blockers are closed.

## Pull requests

**PRs as a request surface: no.**

If enabled, use the corresponding `gh pr view`, `gh pr diff`, `gh pr comment`, `gh pr edit` and `gh pr close` commands for external PRs.

## Wayfinding

- Keep the map in one issue labelled `wayfinder:map`, with Notes, Decisions so far and Fog sections.
- Link work as sub-issues using `wayfinder:research`, `wayfinder:prototype`, `wayfinder:grilling` or `wayfinder:task` as appropriate.
  If sub-issues are unavailable, list children in a task list on the map and link back from each child.
- Pick the first open, unassigned child in map order whose blockers are closed.
- Claim it with `gh issue edit <number> --add-assignee @me`.
- Resolve it by commenting with the outcome, closing the issue and recording the decision and issue link in the map.
