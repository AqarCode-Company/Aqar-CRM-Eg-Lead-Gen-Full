'use client';
import { createContext, useContext, type ReactNode } from 'react';

/**
 * The frame a protected route renders in when the shell steps aside.
 *
 * The shell is the product's chrome, and a visitor who has not signed in has not earned it - so for
 * a signed-out visitor the shell returns the route's own content instead of the frame. That is the
 * right shape for the sign-in screen, and it left the document with no main landmark at all: the
 * shell's `<main>` is inside the shell, and the routes behind it are not obliged to render one.
 * Two of them did not, and a stranger got a page whose content sat in no landmark.
 *
 * So the signed-out branch renders this instead of the children bare. It is a wrapper, not a shell:
 * one `<main>`, no header, no sidebar, no navigation, nothing a visitor could mistake for being
 * inside the application. It adds no class and no box, so the sign-in screens measure exactly what
 * they measured before, and it computes nothing: language and theme are already on `<html>`, set by
 * the root layout from the same cookies.
 *
 * The scope says an ancestor already owns the landmark, and `AuthShell` reads it: on the routes
 * outside the protected group the sign-in screen is still the page's main, and inside this frame it
 * steps down to a plain column, so a page never ends up with two.
 */
const InsideMainLandmark = createContext(false);

export function MainLandmarkScope({ children }: { children: ReactNode }) {
  return <InsideMainLandmark.Provider value>{children}</InsideMainLandmark.Provider>;
}

/** Whether an ancestor already renders the document's main landmark. */
export function useInsideMainLandmark(): boolean {
  return useContext(InsideMainLandmark);
}

export function SignedOutFrame({ children }: { children: ReactNode }) {
  return (
    <MainLandmarkScope>
      <main>{children}</main>
    </MainLandmarkScope>
  );
}
