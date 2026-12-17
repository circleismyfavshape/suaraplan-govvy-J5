"use client";

// Copyright 2023 Vercel, Inc.
// SPDX-License-Identifier: Apache-2.0
// Adapted from https://github.com/vercel/ai-elements/blob/main/packages/elements/src/conversation.tsx
// Uses Arc UI and plain CSS for the resident workspace.

import { ArrowDown } from "lucide-react";
import { useReducedMotion } from "motion/react";
import type { ComponentProps, ReactNode } from "react";
import { StickToBottom, useStickToBottomContext } from "use-stick-to-bottom";
import { Button } from "@/components/arc/button/button";

export function Conversation(props: ComponentProps<typeof StickToBottom>) {
  const animation = useReducedMotion() ? "instant" : "smooth";
  return <StickToBottom className="conversation" initial={animation} resize={animation} role="log" {...props} />;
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
        contentRef.current?.focus({ preventScroll: true });
        void scrollToBottom(reducedMotion ? "instant" : "smooth");
      }}
    >
      <ArrowDown size={14} aria-hidden="true" />
      Latest message
    </Button>
  );
}
