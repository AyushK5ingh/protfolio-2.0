import runpy, sys, os
here = os.path.dirname(os.path.abspath(__file__))
runpy.run_path(os.path.join(here, "convert_groups.py"))
runpy.run_path(os.path.join(here, "optimize_export.py"), run_name="__main__")
