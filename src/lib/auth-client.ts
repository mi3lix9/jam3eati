import { createAuthClient } from "better-auth/react"
import type { BetterAuthClientPlugin } from "better-auth/client"
import { adminClient, usernameClient } from "better-auth/client/plugins"

import type { telegramMiniApp } from "@/lib/telegram-auth"

/** `authClient.telegram.miniApp({ initData })`, see src/lib/telegram-auth.ts. */
function telegramMiniAppClient() {
  return {
    id: "telegram-mini-app",
    $InferServerPlugin: {} as ReturnType<typeof telegramMiniApp>,
    pathMethods: { "/telegram/mini-app": "POST" },
    atomListeners: [
      {
        matcher: (path) => path === "/telegram/mini-app",
        signal: "$sessionSignal",
      },
    ],
  } satisfies BetterAuthClientPlugin
}

export const authClient = createAuthClient({
  plugins: [usernameClient(), adminClient(), telegramMiniAppClient()],
})
