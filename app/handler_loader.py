import importlib
import sys
from typing import Any

from app.workspace import HANDLERS_DIR, WORKSPACE_DIR


class HandlerLoader:
    def __init__(self):
        self._module_mtimes: dict[str, float] = {}

    def load_handler(self, module_path: str, function_name: str) -> Any:
        ws_str = str(WORKSPACE_DIR.resolve())
        if ws_str not in sys.path:
            sys.path.insert(0, ws_str)

        handler_file = HANDLERS_DIR / (module_path.replace("handlers.", "") + ".py")
        current_mtime = handler_file.stat().st_mtime if handler_file.exists() else 0

        if module_path in sys.modules:
            if self._module_mtimes.get(module_path) != current_mtime:
                importlib.reload(sys.modules[module_path])
                self._module_mtimes[module_path] = current_mtime
            mod = sys.modules[module_path]
        else:
            mod = importlib.import_module(module_path)
            self._module_mtimes[module_path] = current_mtime

        return getattr(mod, function_name)
