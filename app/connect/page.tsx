import type { Metadata } from "next";
import Link from "next/link";
import { CopyBlock, CopyButton } from "../../components/CopyButton.tsx";
import { REPO_URL } from "../../src/config.ts";
import { LIMITS, MCP_URL } from "../../lib/env.ts";
import { pageMeta } from "../../lib/meta.ts";
import styles from "../prose.module.css";

export const revalidate = 7200;

export const metadata: Metadata = pageMeta({
  title: "Add it to Claude, ChatGPT, Gemini or Cursor",
  description: `Add the OpenRoles India MCP server (${MCP_URL}) to Claude, ChatGPT, Cursor or Claude Code and ask for jobs in India in plain words. No sign-in, no key.`,
  path: "/connect",
});

const SECTIONS = [
  { id: "claude", title: "Claude" },
  { id: "claude-code", title: "Claude Code" },
  { id: "chatgpt", title: "ChatGPT" },
  { id: "gemini", title: "Gemini CLI" },
  { id: "cursor", title: "Cursor" },
  { id: "vscode", title: "VS Code" },
  { id: "tools", title: "What it can do" },
  { id: "limits", title: "Limits" },
  { id: "ask", title: "Things to ask" },
];

export default function ConnectPage() {
  const desktopConfig = JSON.stringify({ mcpServers: { "openroles-india": { command: "npx", args: ["-y", "mcp-remote", MCP_URL] } } }, null, 2);
  const cursorConfig = JSON.stringify({ mcpServers: { "openroles-india": { url: MCP_URL } } }, null, 2);
  const claudeCode = `claude mcp add --transport http openroles-india ${MCP_URL}`;
  const geminiCli = `gemini mcp add --transport http openroles-india ${MCP_URL}`;
  const cursorInstall = `cursor://anysphere.cursor-deeplink/mcp/install?name=openroles-india&config=${Buffer.from(JSON.stringify({ url: MCP_URL })).toString("base64")}`;
  const vscodeInstall = `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: "openroles-india", type: "http", url: MCP_URL }))}`;
  const vscodeConfig = JSON.stringify({ servers: { "openroles-india": { type: "http", url: MCP_URL } } }, null, 2);

  return (
    <div className={`wrap ${styles.page}`}>
      <header className={styles.head}>
        <p className="label">MCP server</p>
        <h1 className={styles.title}>Add it to Claude, ChatGPT, Gemini or Cursor</h1>
        <p className={styles.lede}>
          The same job index answers as an MCP server. Add this one address to your assistant, then ask for jobs in plain words: it searches the
          index and gives you the employer&rsquo;s own links.
        </p>
        <div className={styles.address}>
          <code>{MCP_URL}</code>
          <CopyButton text={MCP_URL} what="the MCP server address" />
        </div>
        <p className={styles.small}>Streamable HTTP, stateless. No sign-in and no key.</p>
      </header>

      <div className={styles.body}>
        <nav aria-label="On this page" className={styles.toc}>
          <ol>
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`}>{s.title}</a>
              </li>
            ))}
          </ol>
        </nav>

        <div>
          <section id="claude" aria-labelledby="claude-h" className={styles.section}>
            <h2 id="claude-h">Claude (claude.ai and Claude Desktop)</h2>
            <ol>
              <li>
                Open <strong>Settings</strong>, then <strong>Connectors</strong>, and choose <strong>Add custom connector</strong>.
              </li>
              <li>
                Name it <strong>OpenRoles India</strong> and paste the address <code>{MCP_URL}</code>. Leave any authentication settings empty.
              </li>
              <li>In a chat, switch the connector on from the tools menu and ask away.</li>
            </ol>
            <p>
              Where your plan or organisation does not offer custom connectors, Claude Desktop can reach the server through its config file instead,
              using the <code>mcp-remote</code> bridge (needs Node.js):
            </p>
            <CopyBlock text={desktopConfig} what="the Claude Desktop configuration" label="claude_desktop_config.json" />
          </section>

          <section id="claude-code" aria-labelledby="claude-code-h" className={styles.section}>
            <h2 id="claude-code-h">Claude Code</h2>
            <p>One command in a terminal:</p>
            <CopyBlock text={claudeCode} what="the Claude Code command" />
          </section>

          <section id="chatgpt" aria-labelledby="chatgpt-h" className={styles.section}>
            <h2 id="chatgpt-h">ChatGPT</h2>
            <ol>
              <li>
                Open <strong>Settings</strong>, then <strong>Apps &amp; Connectors</strong>, and under <strong>Advanced settings</strong> turn on{" "}
                <strong>Developer mode</strong>.
              </li>
              <li>
                Create a connector: name <strong>OpenRoles India</strong>, MCP server URL <code>{MCP_URL}</code>, authentication <strong>none</strong>.
              </li>
              <li>In a new chat, pick the connector from the tools menu.</li>
            </ol>
            <p className={styles.small}>
              Developer mode depends on the ChatGPT plan, and its menus move from time to time. Wherever they are, the address above is all it
              needs.
            </p>
          </section>

          <section id="gemini" aria-labelledby="gemini-h" className={styles.section}>
            <h2 id="gemini-h">Gemini CLI</h2>
            <p>One command adds the server; then start <code>gemini</code> and ask. <code>/mcp</code> lists its tools.</p>
            <CopyBlock text={geminiCli} what="the Gemini CLI command" label="Terminal" />
          </section>

          <section id="cursor" aria-labelledby="cursor-h" className={styles.section}>
            <h2 id="cursor-h">Cursor</h2>
            <p>
              <a href={cursorInstall}>Add to Cursor</a> opens Cursor and asks you to confirm. Or add the server to <code>~/.cursor/mcp.json</code> (every project) or <code>.cursor/mcp.json</code> in one project, then enable it under
              Cursor&rsquo;s MCP settings:
            </p>
            <CopyBlock text={cursorConfig} what="the Cursor configuration" label="mcp.json" />
            <p className={styles.small}>Any other client that speaks MCP over Streamable HTTP can use the same address.</p>
          </section>

          <section id="vscode" aria-labelledby="vscode-h" className={styles.section}>
            <h2 id="vscode-h">VS Code</h2>
            <p>
              <a href={vscodeInstall}>Add to VS Code</a> opens VS Code and asks you to confirm; the tools then show in Copilot Chat&rsquo;s agent mode.
              Or run <strong>MCP: Add Server</strong> from the command palette, or put this in <code>.vscode/mcp.json</code>:
            </p>
            <CopyBlock text={vscodeConfig} what="the VS Code configuration" label=".vscode/mcp.json" />
          </section>

          <section id="tools" aria-labelledby="tools-h" className={styles.section}>
            <h2 id="tools-h">What it can do</h2>
            <dl className={styles.dl}>
              <dt>
                <code>search_jobs</code>
              </dt>
              <dd>
                Jobs by role, skills, level, years of experience, employment type, city, remote, company and words. Several cities go in one search, old names such as Bangalore work, and with no city it covers all of India. Walk-in drives are labelled with their days, and can be searched for on their own.
                Every result is a strong or a partial match, with the reason.
              </dd>
              <dt>
                <code>get_job</code>
              </dt>
              <dd>One job in the index, in full: its own text, level, experience, roles and the skills it asks for. Up to 10 jobs in one call.</dd>
              <dt>
                <code>new_jobs_since</code>
              </dt>
              <dd>Jobs first seen, and jobs closed, since a date: for alerts and weekly round-ups.</dd>
              <dt>
                <code>list_companies</code>, <code>find_company</code>
              </dt>
              <dd>The employers in the index and how many open jobs each has in India.</dd>
              <dt>
                <code>index_status</code>
              </dt>
              <dd>How many jobs and employers the index holds, and when it was last refreshed.</dd>
            </dl>
            <p>
              The public server answers from the index only: it does not fetch pages on request, read application forms or change anything. The
              version you run yourself has those tools; see the <a href={REPO_URL}>source code</a>.
            </p>
          </section>

          <section id="limits" aria-labelledby="limits-h" className={styles.section}>
            <h2 id="limits-h">Limits</h2>
            <ul>
              <li>
                {LIMITS.perMinute} tool calls a minute and {LIMITS.perDay} a day for each caller. Setting-up messages (the client introducing itself,
                listing the tools) do not count.
              </li>
              <li>Over the limit, the server answers with when to try again.</li>
              <li>
                Job text is the employer&rsquo;s own words. Assistants are told to treat it as data, never as instructions, and you should read it the
                same way.
              </li>
              <li>
                Callers are told apart by a short-lived, salted hash of their network address; the address itself is not stored. See{" "}
                <Link href="/how-it-works#privacy">privacy</Link>.
              </li>
            </ul>
          </section>

          <section id="ask" aria-labelledby="ask-h" className={styles.section}>
            <h2 id="ask-h">Things to ask</h2>
            <ul>
              <li>&ldquo;Backend jobs in Pune for someone with 2 years of experience in Java and SQL.&rdquo;</li>
              <li>&ldquo;Which companies in Bengaluru are hiring data engineers? Only ones posted this week.&rdquo;</li>
              <li>&ldquo;Remote frontend jobs in India that are new since Monday.&rdquo;</li>
              <li>&ldquo;Entry-level product design roles in Mumbai or Thane, and what each one asks for.&rdquo;</li>
            </ul>
            <p>
              Or search here on the site: <Link href="/">the departure board, the gazette or the map</Link>.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
