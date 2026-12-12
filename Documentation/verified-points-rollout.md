# Kiro verified game points

The wallet banks server-derived points from eligible completed rounds across
games. Each 500 points earns one Kiro Coin. Remainders stay in the bank; the
existing daily cap can defer a payout without losing those points. The proof is
account- and version-bound and preserves exactly-once settlement.

All 15 bundled games have a reviewed verified mode in the rollout, alongside
Dino Run and Snakes & Ladders. The normal practice modes remain playable and
do not post a reward. Chess and other games distinguish eligible outcomes or
solo modes in their verified options. Legal deterministic replay proves the
result; it does not prove a human made the moves.

In Kiro Studio, an eligible creator can select a reviewed template and customize
its title, instructions and art. New eligible publications bind the exact artifact,
canonical game/version, creator identity, and reviewed rules before accepting
input evidence. The first template is a fixed-tick runner. Freeform generated
HTML remains private practice under the pilot, and already published practice
editions are not rewritten. Adding another template requires a new reviewed
server verifier and matching client rules.

Local QA uses demo-kiro loopback emulators. Private Vercel QA additionally
requires the existing protected Preview environment, the explicit pilot flags,
exact authorized tester UIDs, and a pin to the reviewed Git commit. Never use this rollout as a production
deployment. Before APK delivery, check live/ready, exact deployment SHA, the
handset build, and live sign-in with a permitted tester. A GitHub pass or browser
pass alone is not a Samsung sign-off.
