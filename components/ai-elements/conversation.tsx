"use client";

// Copyright 2023 Vercel, Inc.
// SPDX-License-Identifier: Apache-2.0
// Adapted from https://github.com/vercel/ai-elements/blob/main/packages/elements/src/conversation.tsx
// Uses Arc UI and plain CSS for the resident workspace.

import { ArrowDown } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useEffect, type ComponentProps, type ReactNode } from "react";
import { StickToBottom, useStickToBottomContext } from "use-stick-to-bottom";
import { Button } from "@/components/arc/button/button";

function ScrollPositionGuard() {
  const { scrollRef, state, stopScroll } = useStickToBottomContext();
  useEffect(() => {
    const scrollEl = scrollRef.current;
    if (!scrollEl) return;
    const onScroll = () => {
      // Ensure scrolling away from the bottom always releases stick-to-bottom,
      // including on the first scroll event before lastScrollTop is initialized.
      if (
        !state.resizeDifference &&
        scrollEl.scrollTop !== state.ignoreScrollToTop &&
        !state.isNearBottom &&
        state.isAtBottom &&
        !state.animation
      ) {
        stopScroll();
      }
    };
    scrollEl.addEventListener("scroll", onScroll, { passive: true });
    return () => scrollEl.removeEventListener("scroll", onScroll);
  }, [scrollRef, state, stopScroll]);
  return null;
}

export function Conversation({ children, ...props }: ComponentProps<typeof StickToBottom>) {
  const animation = useReducedMotion() ? "instant" : "smooth";
  return (
    <StickToBottom
      className="conversation"
      initial={animation}
      resize={animation}
      role="log"
      aria-live="off"
      {...props}
    >
      {typeof children === "function"
        ? (context) => (
            <>
              <ScrollPositionGuard />
              {children(context)}
            </>
          )
        : (
            <>
              <ScrollPositionGuard />
              {children}
            </>
          )}
    </StickToBottom>
  );
}

export function ConversationContent(props: ComponentProps<typeof StickToBottom.Content>) {
  return <StickToBottom.Content className="conversation-content" scrollClassName="conversation-scroll" {...props} />;
}

export function ConversationEmptyState({ title, description, children }: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="conversation-empty">
      <h2>{title}</h2>
      <p>{description}</p>
      {children}
    </div>
  );
}

export function ConversationScrollButton() {
  const { contentRef, isAtBottom, scrollToBottom } = useStickToBottomContext();
  const reducedMotion = useReducedMotion();
  if (isAtBottom) return null;

  return (
    <Button
      className="conversation-jump"
      size="sm"
      variant="secondary"
      type="button"
      onClick={() => {
        const instant =
          Boolean(reducedMotion) ||
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        contentRef.current?.focus({ preventScroll: true });
        void scrollToBottom(instant ? "instant" : "smooth");
      }}
    >
      <ArrowDown size={14} aria-hidden="true" />
      Latest message
    </Button>
  );
}
