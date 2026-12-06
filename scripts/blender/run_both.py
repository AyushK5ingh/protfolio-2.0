import runpy, sys, os
here = os.path.dirname(os.path.abspath(__file__))
# optional per-model step first (hide rig widgets, extract a car from a scene, decimate…)
prep = os.environ.get("CAR_PREP")
if prep:
    runpy.run_path(prep)
runpy.run_path(os.path.join(here, "convert_groups.py"))
runpy.run_path(os.path.join(here, "optimize_export.py"), run_name="__main__")
