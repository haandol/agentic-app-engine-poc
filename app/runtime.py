from fastapi import APIRouter, HTTPException, Request

from app.handler_loader import HandlerLoader

router = APIRouter(prefix="/api", tags=["runtime"])

_loader = HandlerLoader()


@router.api_route("/{path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH"])
async def dispatch(path: str, request: Request):
    ws = request.app.state.workspace
    routes = ws.load_routes()

    method = request.method
    route_key = f"{method} /{path}"

    route_info = routes.get(route_key)
    if not route_info:
        for key, val in routes.items():
            parts = key.split(" ", 1)
            if len(parts) == 2 and parts[0] == method and parts[1].strip("/") == path.strip("/"):
                route_info = val
                break

    if not route_info:
        raise HTTPException(status_code=404, detail=f"No handler for {route_key}")

    module_path = route_info["module"]
    function_name = route_info.get("function", "handle")

    try:
        handler_fn = _loader.load_handler(module_path, function_name)
    except (ImportError, AttributeError) as e:
        raise HTTPException(status_code=500, detail=f"Failed to load handler: {e}")

    body = None
    if method in ("POST", "PUT", "PATCH"):
        try:
            body = await request.json()
        except Exception:
            body = {}

    handler_request = {
        "method": method,
        "path": f"/{path}",
        "query_params": dict(request.query_params),
        "path_params": request.path_params,
        "body": body,
    }

    try:
        result = handler_fn(handler_request)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Handler error: {e}")

    return result
