"use client";

import { Show, SignInButton, UserButton } from "@clerk/nextjs";
import posthog from "posthog-js";

export function HeaderAuth() {
  return (
    <>
      <Show when="signed-out">
        <SignInButton>
          <button
            className="header-login"
            onClick={() => posthog.capture("login_clicked", { location: "site_header" })}
            type="button"
          >
            Login
          </button>
        </SignInButton>
      </Show>
      <Show when="signed-in">
        <UserButton />
      </Show>
    </>
  );
}
