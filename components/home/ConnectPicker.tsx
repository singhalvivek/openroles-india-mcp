"use client";

import { useState, type ReactNode } from "react";
import { CopyButton } from "../CopyButton.tsx";
import styles from "./Home.module.css";

export interface ConnectLinks {
  mcpUrl: string;
  cursorInstall: string;
  vscodeInstall: string;
}

type Assistant = "claude" | "chatgpt" | "gemini" | "cursor" | "vscode" | "claude-code";
const ASSISTANTS: { id: Assistant; name: string }[] = [
  { id: "claude", name: "Claude" },
  { id: "chatgpt", name: "ChatGPT" },
  { id: "gemini", name: "Gemini" },
  { id: "cursor", name: "Cursor" },
  { id: "vscode", name: "VS Code" },
  { id: "claude-code", name: "Claude Code" },
];

const STARTER = "Use OpenRoles India to find backend jobs in Pune that ask for 3 years of experience or less.";

/** The address on a line of its own, with its copy button. */
function Address({ url }: { url: string }) {
  return (
    <span className={styles.address}>
      <code>{url}</code>
      <CopyButton text={url} what="the server address" />
    </span>
  );
}

/** A command to paste in a terminal, with its copy button. */
function Command({ text }: { text: string }) {
  return (
    <span className={styles.address}>
      <code>{text}</code>
      <CopyButton text={text} what="the command" />
    </span>
  );
}

/**
 * Setting the server up in the visitor's own assistant: pick it, follow two or three plain steps.
 * The menus named are each app's own; they move now and then, so /connect has the long version.
 */
export function ConnectPicker({ links }: { links: ConnectLinks }) {
  const [on, setOn] = useState<Assistant>("claude");
  const { mcpUrl } = links;
  const steps: Record<Assistant, ReactNode> = {
    claude: (
      <ol className={styles.steps}>
        <li>
          In Claude (web or desktop app) open <strong>Settings → Connectors</strong> and choose <strong>Add custom connector</strong>.
        </li>
        <li>
          Name it <strong>OpenRoles India</strong> and paste the address: <Address url={mcpUrl} />
        </li>
        <li>In a new chat, switch OpenRoles India on from the tools menu and ask for jobs in plain words.</li>
      </ol>
    ),
    chatgpt: (
      <ol className={styles.steps}>
        <li>
          In ChatGPT open <strong>Settings → Apps &amp; Connectors → Advanced</strong> and turn on <strong>Developer mode</strong>.
        </li>
        <li>
          Choose <strong>Create</strong>, name it <strong>OpenRoles India</strong>, paste the address and pick <strong>No authentication</strong>:{" "}
          <Address url={mcpUrl} />
        </li>
        <li>In a new chat, pick OpenRoles India from the tools menu and ask away.</li>
      </ol>
    ),
    gemini: (
      <ol className={styles.steps}>
        <li>
          In <strong>Gemini CLI</strong>, add the server with one command: <Command text={`gemini mcp add --transport http openroles-india ${mcpUrl}`} />
        </li>
        <li>
          Start <code>gemini</code> and ask for jobs; <code>/mcp</code> lists the server&rsquo;s tools.
        </li>
      </ol>
    ),
    cursor: (
      <ol className={styles.steps}>
        <li>
          <a className={styles.install} href={links.cursorInstall}>
            Add to Cursor
          </a>{" "}
          opens Cursor and asks you to confirm.
        </li>
        <li>
          Or add it by hand in Cursor&rsquo;s MCP settings with this address: <Address url={mcpUrl} />
        </li>
      </ol>
    ),
    vscode: (
      <ol className={styles.steps}>
        <li>
          <a className={styles.install} href={links.vscodeInstall}>
            Add to VS Code
          </a>{" "}
          opens VS Code and asks you to confirm (Copilot Chat, agent mode).
        </li>
        <li>
          Or run <strong>MCP: Add Server</strong>, choose HTTP, and paste: <Address url={mcpUrl} />
        </li>
      </ol>
    ),
    "claude-code": (
      <ol className={styles.steps}>
        <li>
          In a terminal: <Command text={`claude mcp add --transport http openroles-india ${mcpUrl}`} />
        </li>
        <li>
          Start <code>claude</code> and ask for jobs.
        </li>
      </ol>
    ),
  };

  return (
    <section className={styles.connect} aria-labelledby="connect-title">
      <h2 id="connect-title" className={styles.connectTitle}>
        Set it up in a minute
      </h2>
      <p className={styles.connectWhat}>
        Your assistant can&rsquo;t see job sites by itself. Adding OpenRoles India gives it this index to search: free, no account, no key.
      </p>
      <div className={styles.picker} role="group" aria-label="Your assistant">
        {ASSISTANTS.map((a) => (
          <button key={a.id} type="button" className={styles.pick} aria-pressed={a.id === on} onClick={() => setOn(a.id)}>
            {a.name}
          </button>
        ))}
      </div>
      <div className={styles.how} aria-live="polite">
        {steps[on]}
      </div>
      <div className={styles.starter}>
        <p className={styles.starterLabel}>Then try</p>
        <p className={styles.starterText}>&ldquo;{STARTER}&rdquo;</p>
        <CopyButton text={STARTER} what="the example question" />
      </div>
      <p className={styles.connectMore}>
        <a href="/connect">More assistants, and what to do if a menu has moved</a>
      </p>
    </section>
  );
}
