interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleIdApi {
  initialize: (cfg: { client_id: string; callback: (res: GoogleCredentialResponse) => void }) => void;
  renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
}

declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleIdApi } };
  }
}

let gsiPromise: Promise<GoogleIdApi> | null = null;

export function loadGoogleIdentity(): Promise<GoogleIdApi> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Google sign-in requires a browser"));
  }
  const existing = window.google?.accounts?.id;
  if (existing) return Promise.resolve(existing);

  gsiPromise ??= new Promise<GoogleIdApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = () => {
      const api = window.google?.accounts?.id;
      if (api) resolve(api);
      else reject(new Error("Google Identity Services unavailable"));
    };
    script.onerror = () => {
      gsiPromise = null;
      reject(new Error("Could not load Google sign-in script"));
    };
    document.head.appendChild(script);
  });

  return gsiPromise;
}

export function decodeGoogleIdToken(idToken: string): { email?: string; name?: string } {
  try {
    const part = idToken.split(".")[1];
    if (!part) return {};
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=");
    const json = decodeURIComponent(escape(atob(base64)));
    const payload = JSON.parse(json) as { email?: unknown; name?: unknown };
    return {
      email: typeof payload.email === "string" ? payload.email : undefined,
      name: typeof payload.name === "string" ? payload.name : undefined,
    };
  } catch {
    return {};
  }
}
