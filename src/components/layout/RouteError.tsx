import { isRouteErrorResponse, Link, useRouteError } from "react-router";
import { Button } from "@/components/ui/button";

export function RouteError() {
  const err = useRouteError();
  const msg = isRouteErrorResponse(err) ? `${err.status} — ${err.statusText}` : (err as Error)?.message ?? "Something went wrong";
  return (
    <div className="grid min-h-dvh place-items-center p-6 text-center">
      <div className="space-y-3">
        <p className="text-5xl font-extrabold text-primary">Oops</p>
        <p className="text-muted-foreground">{msg}</p>
        <Button asChild><Link to="/">Go home</Link></Button>
      </div>
    </div>
  );
}
