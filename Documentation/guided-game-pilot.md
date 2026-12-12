# Guided creator game pilot

In a pilot-enabled account, open AI Game Studio → **Build from a prompt · free**.
Try `Make a forest dino runner called "Fern Dash"`, or substitute neon or sunset.
This is a deterministic guided builder, not a Gemini/Janus request. It does not
spend coins. It only interprets the supported starter type, theme and title.
Unsupported ideas are rejected with an example rather than silently changed.

The backend maps the prompt to a reviewed manifest, binds the draft to its owner,
project, and version, and runs the reviewed Dino renderer and simulation.
The player opens the private draft in isolated practice. A later protected
pilot publication uses the existing source- and version-bound replay mechanism;
private previews never earn rewards. Generation retry uses one operation ID.

The next acceptance milestone is a second distinct reviewed runtime (Water Sort),
followed by prompt → preview → publish → reopen on physical Android. Test packing
and live provider behavior separately; neither the guided builder nor local
Firebase tests prove live Gemini/Janus generation or production readiness.
