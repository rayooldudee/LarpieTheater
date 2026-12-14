# Profile visibility update

New accounts are public by default, and viewing timestamps and progress are public by default. Users can disable either setting independently under Edit profile. Password signup and newly created OAuth accounts initialize these defaults. Signup notice discloses sharing.

A new additive preference table preserves existing profiles and progress without rewriting them. Existing private profiles remain private; existing accounts without an explicit progress setting retain previously private timestamps until the owner chooses to share. Hiding a profile overrides its progress-sharing choice. Hiding progress omits precise fields server-side; local resume remains intact. The visitor view shows saved position and duration as text when shared, and removes unavailable profiles on refresh.

Regression and integration tests have been updated, not executed in this editing session. Run the complete Node 24 suite and isolated staging journey before merging. No production deployment or storage change is performed by this branch.
