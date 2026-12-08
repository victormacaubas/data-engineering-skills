# Gate canaries

A fail-once check proves a contract can fail on the day it is written. A canary keeps proving it. Each canary is one deliberate violation, kept as a patch, with the gate step that must fail on it. A script applies each patch to a scratch copy of the tree, runs that step, and fails if the step passes.

Offer canaries when agents will do most of the coding. Every new contract, ban, or lint then gets its own canary in the change that adds it, and the fail-once table in ADR 0007 stops depending on someone remembering to break the new entry by hand.

## Layout

    canaries/
      manifest.txt           # one line per canary: <name> <gate step>
      deny-reqwest-in-engine.patch
      clock-system-now.patch
      registry-missing-source.patch

- One patch per contract, named for what it breaks. The patch is the smallest change that triggers the contract: one import, one dependency line, one bad registry entry.
- `manifest.txt` names the gate step for each patch, such as `lint`, `deny`, or `test`. The step is a target of the gate command, so the canary runs the same check the gate runs, and nothing else.

## The runner

For each line of the manifest:

1. Create a scratch worktree of `HEAD` (`git worktree add --detach <tmp>`).
2. Apply the patch (`git -C <tmp> apply canaries/<name>.patch`). A patch that no longer applies is a failure: the code it targets moved, so the canary must be rewritten.
3. Run the named gate step in the worktree. Expect a non-zero exit.
4. Remove the worktree, whatever the result.

Print one line per canary and exit non-zero if any canary was not caught or did not apply:

```sh
#!/bin/sh
# scripts/canaries.sh. See docs/adr/0007-toolchain-and-quality-gate.md.
set -u
fail=0
while read -r name step; do
    dir=$(mktemp -d)
    git worktree add --quiet --detach "$dir" HEAD
    if ! git -C "$dir" apply "canaries/$name.patch"; then
        echo "$name: patch does not apply"; fail=1
    elif make -C "$dir" "$step" >/dev/null 2>&1; then
        echo "$name: NOT caught by $step"; fail=1
    else
        echo "$name: caught by $step"
    fi
    git worktree remove --force "$dir"
done < canaries/manifest.txt
exit "$fail"
```

The active language pack has any setup a worktree needs, such as a shared build cache.

## Where it runs

In CI, as its own workflow, on every pull request that changes gate configuration and on a schedule. The gate workflow still runs only the gate command; the canaries workflow runs only the canary script. Not in the pre-push gate: each canary runs one gate step from cold, so the set takes longer than the gate itself, and a slow pre-push hook gets bypassed.

ADR 0007 records that canaries exist, where they run, and the rule that a change adding a contract adds its canary. The manifest is then the fail-once record, and ADR 0007 points to it instead of keeping a table.
