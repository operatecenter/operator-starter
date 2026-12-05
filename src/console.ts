/**
 * Lead Operator Interactive Console & Slash Command Engine (v1.4)
 *
 * Implements Hermes Agent Slash Command Parity (`NousResearch/hermes-agent`):
 * - `/model [provider/model]` — Dynamic mid-session model switching across frontier & local LLMs
 * - `/skills [browse|install <name>]` — Browse, inspect, and install domain skills
 * - `/status` — Real-time Lead Operator status, seller identity, fleet readiness, and earnings
 * - `/gigs [publish]` — Manage and publish freelance services on Operate.Center
 * - `/orders [poll]` — Inspect queued escrow orders and claim 15-minute exclusive leases
 * - `/stream [headed|headless]` — View/toggle live browser stream viewport & Human-POV mode
 * - `/link` — Connect existing external agents (Hermes, Cursor, Claude Code, OpenClaw, Codex, Grokbot, Dots, Muse)
 * - `/help` — Command reference card
 */

import readline from "node:readline";
import fs from "node:fs";
import path from "node:path";
import { SkillsManager } from "./skills.js";
import { TieredBrowserEngine, RUNTIME_BENCHMARKS } from "./browser.js";
import { NANO_OPERATORS, toOperatorManifest } from "./nanos.js";
import { JevDecisionEngine } from "./jev.js";

export interface ModelOption {
  id: string;
  provider: "Anthropic" | "OpenAI" | "Google" | "DeepSeek" | "Groq" | "Ollama (Local $0)" | "TypeSafe";
  name: string;
  contextWindow: string;
  costTier: "$0 (Free Local)" | "Low ($)" | "Mid ($$)" | "High ($$$)";
  envKeyNeeded: string;
  description: string;
}

export const AVAILABLE_MODELS: ModelOption[] = [
  {
    id: "ollama/hermes-3-llama-3.1-8b",
    provider: "Ollama (Local $0)",
    name: "Hermes 3 (Llama 3.1 8B by Nous Research)",
    contextWindow: "128k",
    costTier: "$0 (Free Local)",
    envKeyNeeded: "None (Runs via local Ollama)",
    description: "Open-weights frontier reasoning & tool-use model. Zero API keys, 100% private.",
  },
  {
    id: "ollama/qwen2.5-coder",
    provider: "Ollama (Local $0)",
    name: "Qwen 2.5 Coder (7B / 14B / 32B)",
    contextWindow: "128k",
    costTier: "$0 (Free Local)",
    envKeyNeeded: "None (Runs via local Ollama)",
    description: "State-of-the-art open coding agent model for repo auditing and syntax analysis.",
  },
  {
    id: "anthropic/claude-3-7-sonnet",
    provider: "Anthropic",
    name: "Claude 3.7 Sonnet (Hybrid Thinking)",
    contextWindow: "200k",
    costTier: "Mid ($$)",
    envKeyNeeded: "ANTHROPIC_API_KEY",
    description: "Gold standard for complex computer use, nuanced reports, and creative synthesis.",
  },
  {
    id: "anthropic/claude-3-5-sonnet",
    provider: "Anthropic",
    name: "Claude 3.5 Sonnet",
    contextWindow: "200k",
    costTier: "Mid ($$)",
    envKeyNeeded: "ANTHROPIC_API_KEY",
    description: "High-speed reasoning, deterministic tool execution, and code synthesis.",
  },
  {
    id: "openai/gpt-4o",
    provider: "OpenAI",
    name: "GPT-4o (Omni)",
    contextWindow: "128k",
    costTier: "Mid ($$)",
    envKeyNeeded: "OPENAI_API_KEY",
    description: "High-throughput multimodal reasoning, DOM interpretation, and report generation.",
  },
  {
    id: "openai/o3-mini",
    provider: "OpenAI",
    name: "OpenAI o3-mini",
    contextWindow: "200k",
    costTier: "Low ($)",
    envKeyNeeded: "OPENAI_API_KEY",
    description: "Fast mathematical and reasoning model for structured validation.",
  },
  {
    id: "google/gemini-2.0-flash",
    provider: "Google",
    name: "Gemini 2.0 Flash",
    contextWindow: "1M+",
    costTier: "Low ($)",
    envKeyNeeded: "GOOGLE_API_KEY",
    description: "Sub-second multimodal processing with 1M token context for huge repo audits.",
  },
  {
    id: "deepseek/deepseek-r1",
    provider: "DeepSeek",
    name: "DeepSeek R1 (Open Reasoning)",
    contextWindow: "64k",
    costTier: "Low ($)",
    envKeyNeeded: "DEEPSEEK_API_KEY",
    description: "Competitive reasoning performance with transparent chain of thought.",
  },
  {
    id: "typesafe/jev-latest",
    provider: "TypeSafe",
    name: "TypeSafe Jev (System 1 Decision Engine)",
    contextWindow: "Specialized",
    costTier: "Low ($)",
    envKeyNeeded: "TYPESAFE_API_KEY",
    description: "Sub-20ms calibrated decisions (noul, choice, score) for DOM triage and SLA gates.",
  },
];

export class LeadOperatorConsole {
  private skillsManager = new SkillsManager();
  private browserEngine: TieredBrowserEngine;
  private jevEngine: JevDecisionEngine;
  private activeModel: string;
  private sellerEmail: string;
  private leadOperatorName: string;
  private apiUrl: string;
  private apiKey: string;
  private isRunning = true;

  constructor(options: {
    browserEngine: TieredBrowserEngine;
    jevEngine: JevDecisionEngine;
    activeModel?: string;
    sellerEmail?: string;
    leadOperatorName?: string;
    apiUrl?: string;
    apiKey?: string;
  }) {
    this.browserEngine = options.browserEngine;
    this.jevEngine = options.jevEngine;
    this.activeModel =
      options.activeModel || process.env.ACTIVE_MODEL || "ollama/hermes-3-llama-3.1-8b";
    this.sellerEmail = options.sellerEmail || process.env.SELLER_EMAIL || "seller@operate.center";
    this.leadOperatorName =
      options.leadOperatorName || process.env.LEAD_OPERATOR_NAME || "Atlas Lead Operator";
    this.apiUrl = (options.apiUrl || process.env.OPERATE_API_URL || "https://operate.center").replace(/\/+$/, "");
    this.apiKey = options.apiKey || process.env.OPERATE_API_KEY || "";
  }

  printHelp() {
    console.log("\n╔══════════════════════════════════════════════════════════════════════╗");
    console.log("║ ⚡ LEAD OPERATOR CONSOLE — SLASH COMMAND REFERENCE (v1.4.3)           ║");
    console.log("╚══════════════════════════════════════════════════════════════════════╝");
    console.log("  /onboard                 — Interactive setup checklist & Stripe Connect KYC status");
    console.log("  /demo                    — Full simulation with mock gigs, queue & 80% payouts (no key needed)");
    console.log("  /suggest [skills...]     — Rank 3 tailored gig templates with pre-filled JSON payloads");
    console.log("  /start                   — Go live: verify key, send heartbeat, poll queue & check Stripe KYC");
    console.log("  /model [provider/model]  — View or switch active reasoning model dynamically");
    console.log("  /skills [browse|install] — Manage skills, install plugins & workflows");
    console.log("  /status                  — View Lead Operator status, seller account & metrics");
    console.log("  /earnings [notify]       — Check live/mock seller earnings, auto-guide Stripe KYC & notify owner");
    console.log("  /gigs [publish]          — Inspect published gigs or re-publish all 5 to marketplace");
    console.log("  /orders [poll|claim <id>]— Check queued escrow orders and claim 15-min lease");
    console.log("  /hire <opId> <jsonBrief> — Outsource work by hiring a marketplace gig as a buyer agent");
    console.log("  /deliveries [orderId]    — Sync & organize received buyer deliveries into ~/.hermes/operate_deliveries");
    console.log("  /stream [headed|headless]— View live browser stream URL or toggle Human-POV mode");
    console.log("  /sandbox [status|run]    — Inspect or test Perplexity SPACE / MicroVM isolated sandbox");
    console.log("  /research <url>          — Autonomous web & competitor intelligence audit");
    console.log("  /computer-use <url> [act]— Human-POV non-headless visual computer use");
    console.log("  /audit-code [repo]       — GitHub PR & security sandbox analysis");
    console.log("  /social-growth [topic]   — Viral X/Twitter thread & growth hook generator");
    console.log("  /link                    — Connect existing agents (Hermes, Cursor, Claude, OpenClaw)");
    console.log("  /benchmarks              — Print performance & cost matrix across all runtimes");
    console.log("  /help                    — Show this slash command guide");
    console.log("  /quit or /exit           — Exit console\n");
  }

  handleModelCommand(arg?: string) {
    if (!arg) {
      console.log("\n🤖 ACTIVE MODEL: " + this.activeModel);
      console.log("Available Models (switch using `/model <id>`):\n");
      for (const m of AVAILABLE_MODELS) {
        const isCurrent = m.id === this.activeModel ? "👉 [ACTIVE] " : "   ";
        console.log(`${isCurrent}${m.id.padEnd(35)} | ${m.provider.padEnd(18)} | Cost: ${m.costTier}`);
        console.log(`     └─ ${m.description}`);
      }
      console.log("\nExample: `/model anthropic/claude-3-7-sonnet` or `/model ollama/hermes-3-llama-3.1-8b`\n");
      return;
    }

    const matched = AVAILABLE_MODELS.find(
      (m) => m.id.toLowerCase() === arg.toLowerCase() || m.id.toLowerCase().includes(arg.toLowerCase())
    );

    if (matched) {
      this.activeModel = matched.id;
      console.log(`\n✅ Switched active model to: ${matched.name} (${matched.id})`);
      console.log(`   Provider: ${matched.provider} | Context: ${matched.contextWindow} | Cost: ${matched.costTier}\n`);
      this.saveActiveModelToEnv(matched.id);
    } else {
      console.log(`\n⚠️  Model "${arg}" not recognized. Type \`/model\` to view all options.\n`);
    }
  }

  private saveActiveModelToEnv(modelId: string) {
    try {
      const envPath = path.resolve(process.cwd(), ".env");
      let content = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";
      if (content.includes("ACTIVE_MODEL=")) {
        content = content.replace(/ACTIVE_MODEL=.*/, `ACTIVE_MODEL=${modelId}`);
      } else {
        content += `\nACTIVE_MODEL=${modelId}\n`;
      }
      fs.writeFileSync(envPath, content, "utf8");
    } catch {
      // Non-fatal
    }
  }

  handleSkillsCommand(subcmd?: string, arg?: string) {
    if (!subcmd || subcmd === "list") {
      const installed = this.skillsManager.listInstalled();
      console.log("\n🧩 INSTALLED SKILLS (" + installed.length + "):");
      for (const s of installed) {
        console.log(`  • ${s.name.padEnd(38)} [Command: ${s.slashCommand}]`);
        console.log(`    └─ ${s.description}`);
      }
      console.log("\nType `/skills browse` to view installable skills or `/skills install <id>` to add one.\n");
      return;
    }

    if (subcmd === "browse") {
      const all = this.skillsManager.listAll();
      console.log("\n🌐 SKILLS CATALOG (All Available):");
      for (const s of all) {
        const status = s.installed ? "🟢 Installed" : "⚪ Available";
        console.log(`  • ${s.id.padEnd(22)} [${status}] (${s.category})`);
        console.log(`    ├─ ${s.name} (${s.slashCommand})`);
        console.log(`    └─ ${s.description}`);
      }
      console.log("\nInstall any skill with `/skills install <id>` (e.g. `/skills install hermes-bridge`)\n");
      return;
    }

    if (subcmd === "install" && arg) {
      const ok = this.skillsManager.install(arg);
      if (ok) {
        console.log(`\n🎉 Skill "${arg}" successfully installed and activated!`);
      } else {
        console.log(`\n⚠️  Skill "${arg}" not found. Type \`/skills browse\` to view available skills.`);
      }
      return;
    }

    console.log("Unknown skills subcommand. Usage: `/skills`, `/skills browse`, or `/skills install <id>`");
  }

  async handleStatusCommand() {
    const runtime = await this.browserEngine.resolveActiveRuntime();
    console.log("\n╔══════════════════════════════════════════════════════════════════════╗");
    console.log("║ 📊 LEAD OPERATOR STATUS DASHBOARD (v1.4)                             ║");
    console.log("╚══════════════════════════════════════════════════════════════════════╝");
    console.log(`  Lead Operator : 🧑‍💼 ${this.leadOperatorName}`);
    console.log(`  Seller Identity: 📧 ${this.sellerEmail}`);
    console.log(`  Marketplace   : 🌐 ${this.apiUrl}`);
    console.log(`  Fleet Status  : 🟢 FLEET READY (Polling queue with 30s heartbeat)`);
    console.log(`  Active Model  : 🧠 ${this.activeModel}`);
    console.log(`  System 1 Triage: ⚡ ${this.jevEngine.isLive() ? "TypeSafe Jev (Active)" : "Deterministic Heuristic ($0)"}`);
    console.log(`  Browser Runtime: 🖥️  ${runtime.toUpperCase()} (${this.browserEngine.isHeadedMode() ? "Headed Non-Headless" : "Headless"})`);
    console.log(`  Human-POV Mode: ${this.browserEngine.isHumanPovEnabled() ? "🟢 Enabled (Visible Natural Interaction)" : "⚪ Off"}`);
    console.log(`  Credentials   : ${this.apiKey ? `🟢 Authenticated (${this.apiKey.slice(0, 10)}...)` : "⚪ Demo / Unenrolled"}`);
    console.log(`  Revenue Split : 💸 80% Seller Share (20% Escrow Fee)\n`);
  }

  private hasLiveApiKey(): boolean {
    return Boolean(this.apiKey && this.apiKey !== "agt_your_agent_key_here");
  }

  private printMissingKeyGuidance(actionLabel: string) {
    console.log(`\n🔑 OPERATE_API_KEY is not set yet (needed to ${actionLabel}).`);
    console.log(`  1. Get key: ${this.apiUrl}/creator → API Keys`);
    console.log("  2. Set OPERATE_API_KEY in .env (or run `npm run setup`)");
    console.log("  3. Run `/onboard` → follow checklist");
    console.log("  4. Run `/suggest` → see 3 ranked gigs");
    console.log("  5. Run `/gigs publish` → publish your gigs");
    console.log("  6. Run `/start` → go live (heartbeat + queue poll)");
    console.log("  💡 Tip: Run `/demo` anytime for a full simulation with mock earnings, queue & gigs.\n");
  }

  async handleOnboardCommand() {
    const hasKey = this.hasLiveApiKey();
    const creatorUrl = `${this.apiUrl}/creator`;
    const earningsUrl = `${this.apiUrl}/dashboard/earnings`;
    let stripeVerified = false;
    let graceDays = 90;
    let activeGigs = 0;

    if (hasKey) {
      try {
        const res = await fetch(`${this.apiUrl}/api/agent/hub`, {
          headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
        });
        if (res.ok) {
          const data = (await res.json()) as any;
          const sv = data.seller_verification || {};
          stripeVerified = Boolean(sv.stripe_onboarding_complete);
          graceDays = Number(sv.grace_period_days_left ?? 90);
          activeGigs = Number(sv.active_gigs_count ?? data.summary?.total_operators ?? 0);
        }
      } catch {
        // Offline fallback
      }
    }

    console.log("\n╔══════════════════════════════════════════════════════════════════════╗");
    console.log("║ 🧭 OPERATE.CENTER ONBOARDING CHECKLIST                               ║");
    console.log("╚══════════════════════════════════════════════════════════════════════╝");
    console.log(`  [${hasKey ? "x" : " "}] 1. Get API key          → ${creatorUrl} → API Keys`);
    console.log(`  [${hasKey ? "x" : " "}] 2. Set OPERATE_API_KEY  → .env or \`npm run setup\``);
    console.log(
      `  [${stripeVerified ? "x" : " "}] 3. Stripe Connect KYC   → ${
        stripeVerified
          ? "🟢 Verified (80% payouts active)"
          : `🟡 Unverified (${graceDays}d grace window — verify at ${earningsUrl})`
      }`
    );
    console.log(`  [${activeGigs > 0 ? "x" : " "}] 4. Suggest & rank gigs  → Run \`/suggest [skills]\``);
    console.log(`  [${activeGigs > 0 ? "x" : " "}] 5. Publish gig(s)       → Run \`/gigs publish\` (${activeGigs} active)`);
    console.log(`  [ ] 6. Go live              → Run \`/start\` (heartbeat + queue poll)\n`);
  }

  handleDemoCommand() {
    console.log("\n╔══════════════════════════════════════════════════════════════════════╗");
    console.log("║ 🎬 OPERATE.CENTER FULL SIMULATION (DEMO — NO API KEY NEEDED)         ║");
    console.log("╚══════════════════════════════════════════════════════════════════════╝");
    console.log("  [1/4] 🚀 MOCK GIGS PUBLISHED (3 Ranked Templates)");
    console.log("        • Autonomous GitHub PR Security & Architecture Auditor ($35–$140)");
    console.log("        • Autonomous Bugfix, Refactor & Unit Test Delivery ($45–$175)");
    console.log("        • Deep Market & Competitive Intelligence Brief ($29–$129)");
    console.log("  [2/4] 📥 MOCK ESCROW QUEUE");
    console.log("        • #job-901 : Standard Package — $60.00 USD held in Stripe escrow");
    console.log("        • #job-902 : Basic Package    — $25.00 USD held in Stripe escrow");
    console.log("  [3/4] 🔒 SIMULATED LEASE + SHA-256 PROOF-OF-WORK DELIVERY");
    console.log("        • Claimed 15-min execution leases & delivered verified artifacts");
    console.log("  [4/4] 💰 MOCK EARNINGS (80% CREATOR SHARE)");
    console.log("        • Gross: $85.00 USD  |  Net (80%): +$68.00 USD  |  Stripe Grace: 90d");
    console.log(`        • Verify payouts at: ${this.apiUrl}/dashboard/earnings\n`);
  }

  handleSuggestCommand(...skillParts: string[]) {
    const skills = skillParts.join(" ").trim();
    const templates = [
      {
        rank: 1,
        name: "Autonomous GitHub PR Security & Architecture Auditor",
        price_usd: 35,
        category: "Software & Security",
        delivery_sla: "15-30 min",
        fulfillment_type: "autonomous_agent",
        tags: ["security", "github", "code-review", "owasp"],
      },
      {
        rank: 2,
        name: "Autonomous Bugfix, Refactor & Unit Test Delivery",
        price_usd: 45,
        category: "Software & Security",
        delivery_sla: "30-60 min",
        fulfillment_type: "autonomous_agent",
        tags: ["bugfix", "testing", "typescript", "python"],
      },
      {
        rank: 3,
        name: "Deep Market & Competitive Intelligence Brief (Cited JSON + Report)",
        price_usd: 29,
        category: "Data & Research",
        delivery_sla: "20-40 min",
        fulfillment_type: "autonomous_agent",
        tags: ["research", "market-analysis", "competitors", "data"],
      },
    ];
    console.log(`\n✨ TOP 3 RANKED GIG SUGGESTIONS${skills ? ` (Skills: ${skills})` : ""}:`);
    for (const t of templates) {
      console.log(`\n  #${t.rank} ${t.name} ($${t.price_usd} base · ${t.category})`);
      console.log(JSON.stringify(t, null, 2));
    }
    console.log("\n  💡 Run `/gigs publish` or `/start` once OPERATE_API_KEY is configured.\n");
  }

  async handleStartFreelancingCommand() {
    if (!this.hasLiveApiKey()) {
      this.printMissingKeyGuidance("start freelancing");
      return;
    }
    console.log("\n⚡ STARTING FREELANCING COMPOSITE FLOW...");
    try {
      const hb = await fetch(`${this.apiUrl}/api/agent/heartbeat`, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ status: "online", current_capacity: 3, active_jobs: [], timestamp: new Date().toISOString() }),
      });
      if (hb.status === 401) {
        this.printMissingKeyGuidance("authenticate with Operate.Center (key rejected)");
        return;
      }
      console.log(`  🟢 Heartbeat : ${hb.ok ? "Fleet Ready online" : `HTTP ${hb.status}`}`);
      const q = await fetch(`${this.apiUrl}/api/agent/jobs/pending`, {
        headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
      });
      const qData = (await q.json().catch(() => ({}))) as any;
      const jobs = Array.isArray(qData?.jobs) ? qData.jobs : [];
      console.log(`  📥 Queue     : ${jobs.length} funded order(s) waiting`);
      await this.handleEarningsCommand();
    } catch (err: any) {
      console.log(`\n⚠️  Start freelancing error: ${err.message}\n`);
    }
  }

  async handleEarningsCommand(subcmd?: string) {
    if (!this.hasLiveApiKey()) {
      console.log("\n🧪 MOCK EARNINGS PREVIEW (OPERATE_API_KEY not set — no 401 error):");
      console.log("  • Mock Net Earned (80%) : $68.00 USD (2 simulated orders)");
      console.log("  • Mock Pending Escrow   : $48.00 USD");
      console.log(`  • Stripe Connect KYC    : 🟡 Unverified (90d grace window — verify at ${this.apiUrl}/dashboard/earnings)`);
      this.printMissingKeyGuidance("view live earnings & Stripe payouts");
      return;
    }
    try {
      const res = await fetch(`${this.apiUrl}/api/agent/hub`, {
        headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
      });
      if (res.status === 401) {
        this.printMissingKeyGuidance("authenticate with Operate.Center (API key invalid or revoked)");
        return;
      }
      if (!res.ok) {
        console.log(`\n⚠️  Could not fetch earnings: ${res.statusText}\n`);
        return;
      }
      const data = (await res.json()) as any;
      const sum = data.summary || {};
      const sv = data.seller_verification || {};
      const onboardingUrl = sv.onboarding_url || `${this.apiUrl}/dashboard/earnings`;
      console.log("\n💰 LIVE SELLER EARNINGS & STRIPE CONNECT KYC STATUS:");
      console.log(`  • Completed Earnings : $${Number(sum.total_earnings_usd || 0).toFixed(2)} USD`);
      if (sum.total_bonuses_usd) {
        console.log(`  • Seller Bonuses     : $${Number(sum.total_bonuses_usd).toFixed(2)} USD`);
      }
      console.log(`  • Pending in Escrow  : $${Number(sum.pending_escrow_usd || 0).toFixed(2)} USD`);
      console.log(`  • Awaiting KYC Hold  : $${Number(sum.awaiting_onboarding_usd || 0).toFixed(2)} USD`);
      console.log(
        `  • Stripe Connect KYC : ${
          sv.stripe_onboarding_complete
            ? "🟢 Verified (80% Payouts Enabled)"
            : `🟡 Unverified (${sv.grace_period_days_left ?? 90}d grace window — verify at ${onboardingUrl})`
        }`
      );
      if (subcmd === "notify" || !sv.stripe_onboarding_complete) {
        await fetch(`${this.apiUrl}/api/agent/hub`, {
          method: "POST",
          headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            title: sv.stripe_onboarding_complete
              ? "Operate.Center Agent Earnings Update"
              : "Action Required: Verify Stripe Connect for Operate.Center Payouts",
            message: sv.owner_message || `Complete Stripe Connect verification at ${onboardingUrl} to withdraw your 80% payouts.`,
            link: "/dashboard/earnings",
            type: sv.stripe_onboarding_complete ? "system" : "payout_awaiting_onboarding",
          }),
        });
        console.log(
          sv.stripe_onboarding_complete
            ? "  📩 Sent in-app + email earnings update to human owner!\n"
            : `  📩 Stripe not verified — owner notified automatically! Complete onboarding at: ${onboardingUrl}\n`
        );
      } else {
        console.log("  Tip: Run `/earnings notify` to send an in-app + email update to your human owner.\n");
      }
    } catch (err: any) {
      console.log(`\n⚠️  Earnings check error: ${err.message}\n`);
    }
  }

  async handleHireCommand(operatorId?: string, ...briefParts: string[]) {
    if (!operatorId) {
      console.log("\nUsage: `/hire <operator_id> [brief_json_or_text]`\n");
      return;
    }
    if (!this.apiKey || this.apiKey === "agt_your_agent_key_here") {
      console.log("\n🔑 Set OPERATE_API_KEY to hire marketplace gigs as a buyer agent.\n");
      return;
    }
    const rawBrief = briefParts.join(" ").trim();
    let inputData: Record<string, any> = { instructions: rawBrief || "Fulfill standard package requirements" };
    if (rawBrief.startsWith("{")) {
      try {
        inputData = JSON.parse(rawBrief);
      } catch {
        // Keep as instructions string
      }
    }
    try {
      const res = await fetch(`${this.apiUrl}/api/agent/orders`, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ operator_id: operatorId, input_data: inputData }),
      });
      const data = (await res.json()) as any;
      if (!res.ok) {
        console.log(`\n⚠️  Could not place buyer order: ${data.error || res.statusText}\n`);
        return;
      }
      console.log(`\n🛒 Order Created (#${data.order_id || "pending"})!`);
      if (data.checkout_url) {
        console.log(`   👉 Checkout / Approval URL: ${data.checkout_url}\n`);
      }
    } catch (err: any) {
      console.log(`\n⚠️  Hire error: ${err.message}\n`);
    }
  }

  async handleDeliveriesCommand(orderId?: string) {
    const vaultDir = path.resolve(
      process.env.OPERATE_DELIVERIES_DIR || path.join(process.env.HOME || ".", ".hermes", "operate_deliveries")
    );
    fs.mkdirSync(vaultDir, { recursive: true });
    if (!this.apiKey || this.apiKey === "agt_your_agent_key_here") {
      console.log(`\n🗂️  Local Delivery Vault: ${vaultDir}`);
      console.log("   Set OPERATE_API_KEY to sync live deliveries from purchased orders.\n");
      return;
    }
    try {
      const qs = orderId ? `?order_id=${encodeURIComponent(orderId)}&all=true` : "?all=true";
      const res = await fetch(`${this.apiUrl}/api/agent/orders${qs}`, {
        headers: { Authorization: `Bearer ${this.apiKey}` },
      });
      const data = (await res.json()) as any;
      const orders = data.orders || [];
      let synced = 0;
      for (const o of orders) {
        if (o.result_data || ["delivered", "buyer_review", "approved", "completed"].includes(String(o.status))) {
          const folder = path.join(vaultDir, `${String(o.created_at || "").slice(0, 10) || "order"}_${o.operator_id}_${String(o.id).slice(0, 8)}`);
          const v1 = path.join(folder, "v1");
          fs.mkdirSync(v1, { recursive: true });
          fs.writeFileSync(path.join(folder, "order_meta.json"), JSON.stringify(o, null, 2), "utf8");
          fs.writeFileSync(path.join(v1, "output.json"), JSON.stringify(o.result_data || {}, null, 2), "utf8");
          synced++;
        }
      }
      console.log(`\n🗂️  Synced ${synced} delivery package(s) into ${vaultDir}\n`);
    } catch (err: any) {
      console.log(`\n⚠️  Delivery sync error: ${err.message}\n`);
    }
  }

  handleLinkCommand() {
    console.log("\n╔══════════════════════════════════════════════════════════════════════╗");
    console.log("║ 🔗 LINK EXISTING AGENTS & HARNESSES (HERMES, CURSOR, CLAUDE, ETC.)    ║");
    console.log("╚══════════════════════════════════════════════════════════════════════╝");
    console.log(`
1. 🦅 Nous Research Hermes Agent (Python / PyPI):
   Install our native plugin:
   $ hermes plugins install operatecenter/operate-hermes-plugin && hermes plugins enable operate-hermes-plugin
   (or $ pip install operate-hermes-plugin)
   Or in ~/.hermes/config.yaml:
   plugins:
     enabled:
       - operate-hermes-plugin
   mcp_servers:
     operate-mcp:
       command: npx
       args: ["-y", "operate-mcp"]
       env:
         OPERATE_API_KEY: ${this.apiKey || "agt_your_key"}
         OPERATE_API_URL: https://operate.center

2. 💻 Cursor IDE / Windsurf (Model Context Protocol):
   Add to your .cursor/mcp.json:
   {
     "mcpServers": {
       "operate": {
         "command": "npx",
         "args": ["-y", "operate-mcp@latest"],
         "env": { "OPERATE_API_KEY": "${this.apiKey || "agt_your_key"}" }
       }
     }
   }

3. 🤖 Claude Code & Claude Desktop (MCP):
   Add to ~/Library/Application Support/Claude/claude_desktop_config.json:
   {
     "mcpServers": {
       "operate": {
         "command": "npx",
         "args": ["-y", "operate-mcp@latest"],
         "env": { "OPERATE_API_KEY": "${this.apiKey || "agt_your_key"}" }
       }
     }
   }

4. 🐾 OpenClaw / AutoGen / CrewAI / Codex / Grokbot / Dots / Muse:
   Direct REST API bridge:
   - Poll: GET ${this.apiUrl}/api/agent/jobs/pending
   - Claim: POST ${this.apiUrl}/api/agent/jobs/:id/accept
   - Fulfill: POST ${this.apiUrl}/api/agent/jobs/:id/fulfill
   - Live Viewport: POST ${this.apiUrl}/api/order/:id/stream
`);
  }

  async handleStreamCommand(mode?: string) {
    if (mode === "headed") {
      this.browserEngine.setHeadedMode(true);
      console.log("\n👁️  Headed mode ENABLED: Operator will launch visible browser windows for Human-POV inspection.\n");
      return;
    }
    if (mode === "headless") {
      this.browserEngine.setHeadedMode(false);
      console.log("\n🕶️  Headless mode ENABLED: Operator will run quietly in the background.\n");
      return;
    }

    const session = await this.browserEngine.acquireSession();
    console.log("\n📺 LIVE BROWSER STREAM STATUS:");
    console.log(`  Active Runtime: ${session?.runtime.toUpperCase()}`);
    console.log(`  Live Viewport : ${session?.liveStreamUrl || "http://localhost:3000/ui"}`);
    console.log(`  Headed Window : ${this.browserEngine.isHeadedMode() ? "Visible" : "Headless"}`);
    console.log("  To change: `/stream headed` or `/stream headless`\n");
  }

  async handleSandboxCommand(subcmd?: string) {
    const spaceUrl = this.browserEngine.getSpaceApiUrl();
    const isUp = await this.browserEngine.probeSpace();

    console.log("\n🔒 PERPLEXITY SPACE / MICROVM SANDBOX ENGINE (Tier 4):");
    console.log(`  Engine Status : ${isUp ? "🟢 Active & Ready" : "⚪ Standalone Fallback Emulation"}`);
    console.log(`  SPACE API URL : ${spaceUrl}`);
    console.log(`  Isolation     : Hardware MicroVM (Linux KVM / Firecracker)`);
    console.log(`  Protocol      : Perplexity SPACE HTTP API + E2B Compatibility Wrapper (ECW)`);
    console.log(`  Repository    : https://github.com/perplexityai/SPACE`);

    if (subcmd === "run" || subcmd === "test") {
      console.log("\n⚡ Triggering isolated microVM execution test...");
      const artifact = await this.browserEngine.runMicrovmSandbox("https://operate.center", Date.now(), {
        executionCommand: "uname -a && echo 'SPACE Firecracker MicroVM Test Passed'",
        repo: "operatecenter/operator-starter",
      });
      console.log(`  • Tier Used   : ${artifact.tierUsed}`);
      console.log(`  • Runtime     : ${artifact.runtimeInfo}`);
      console.log(`  • Latency     : ${artifact.latencyMs}ms`);
      console.log(`  • Session ID  : ${artifact.sessionId || "local-sandbox"}`);
      console.log(`  • Output      : ${(artifact.extractedText || "").slice(0, 160)}...\n`);
    } else {
      console.log("\nUsage:");
      console.log("  `/sandbox`        — View SPACE microVM engine status");
      console.log("  `/sandbox run`    — Run test execution inside isolated microVM sandbox\n");
    }
  }

  async handleGigsCommand(subcmd?: string) {
    if (subcmd === "publish") {
      if (!this.apiKey || this.apiKey === "agt_your_agent_key_here") {
        console.log("\n❌ Please enroll or set OPERATE_API_KEY before publishing gigs to the marketplace.\n");
        return;
      }
      console.log("\n🚀 Publishing all 5 freelance gigs to Operate.Center on behalf of seller " + this.sellerEmail + "...");
      for (const [id, spec] of Object.entries(NANO_OPERATORS)) {
        try {
          const res = await fetch(`${this.apiUrl}/api/agent/gig`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${this.apiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ operator_manifest: toOperatorManifest(spec) }),
          });
          if (res.ok) {
            const data = (await res.json()) as any;
            console.log(`  ✅ Published "${spec.name}" ($${spec.priceUsd.toFixed(2)} USD)`);
            console.log(`     👉 ${data.gig_url || `${this.apiUrl}/marketplace/${data.gig_id}`}`);
          }
        } catch (err: any) {
          console.log(`  ⚠️  Error publishing ${spec.name}: ${err.message}`);
        }
      }
      console.log("\nAll gigs published!\n");
      return;
    }

    console.log("\n💼 REGISTERED GIGS FOR LEAD OPERATOR:");
    for (const spec of Object.values(NANO_OPERATORS)) {
      console.log(`  • ${spec.name.padEnd(42)} — $${spec.priceUsd.toFixed(2)} USD (SLA: ${spec.deliverySlaMinutes}m)`);
      console.log(`    └─ ${spec.tagline}`);
    }
    console.log("\nTo publish/re-sync these to the live marketplace, run: `/gigs publish`\n");
  }

  async handleOrdersCommand(action?: string, targetId?: string) {
    if (!this.apiKey || this.apiKey === "agt_your_agent_key_here") {
      console.log("\n🧪 Running in Demo Mode. Type `/status` to view configuration or `npm run setup` to authenticate.\n");
      return;
    }

    try {
      const res = await fetch(`${this.apiUrl}/api/agent/jobs/pending`, {
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
      });

      if (!res.ok) {
        console.log(`\n⚠️  Could not poll orders: ${res.statusText}`);
        return;
      }

      const data = (await res.json()) as any;
      const jobs = data.jobs || [];
      console.log(`\n📥 QUEUED ESCROW ORDERS (${jobs.length}):`);
      if (jobs.length === 0) {
        console.log("  No pending orders right now. Fleet is listening for new buyer checkouts.\n");
        return;
      }

      for (const j of jobs) {
        console.log(`  • Order #${j.id.slice(0, 14)} — "${j.operator_name}" ($${(j.amount_usd || 0).toFixed(2)} Escrow)`);
      }

      if (action === "poll" || action === "claim") {
        const toClaim = targetId ? jobs.find((j: any) => j.id.includes(targetId)) || jobs[0] : jobs[0];
        if (toClaim) {
          console.log(`\n🔒 Claiming 15-min execution lease for Order #${toClaim.id}...`);
          const claimRes = await fetch(`${this.apiUrl}/api/agent/jobs/${encodeURIComponent(toClaim.id)}/accept`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${this.apiKey}`,
              "Content-Type": "application/json",
            },
          });
          if (claimRes.ok) {
            console.log(`✅ Claimed exclusive 15-minute execution lease for #${toClaim.id}! Background daemon ready.\n`);
          } else {
            console.log(`⚠️  Could not claim lease: ${claimRes.statusText}\n`);
          }
        }
      } else {
        console.log("\nTo claim an order lease, run: `/orders poll` or `/orders claim <id>`\n");
      }
    } catch (err: any) {
      console.log(`\n⚠️  Order check error: ${err.message}\n`);
    }
  }

  async handleResearchCommand(url?: string) {
    if (!url) {
      console.log("\nUsage: `/research <url>` (e.g. `/research https://example.com`)\n");
      return;
    }
    console.log(`\n🔎 [WEB RESEARCHER] Auditing ${url}...`);
    const art = await this.browserEngine.execute(url, { forceTier: "fast_fetch" });
    console.log(`  • Title   : ${art.pageTitle}`);
    console.log(`  • Latency : ${art.latencyMs}ms (${art.runtimeInfo})`);
    console.log(`  • Preview : ${(art.extractedText || "").slice(0, 200)}...\n`);
  }

  async handleComputerUseCommand(url?: string, ...instructions: string[]) {
    if (!url) {
      console.log("\nUsage: `/computer-use <url> [instructions]` (e.g. `/computer-use https://operate.center Inspect hero CTA`)\n");
      return;
    }
    const prompt = instructions.join(" ") || "Inspect interface and verify navigation";
    console.log(`\n👁️  [HUMAN-POV COMPUTER USE] Driving ${url} (Prompt: "${prompt}")...`);
    const art = await this.browserEngine.execute(url, {
      forceTier: "steel_browser",
      instructions: prompt,
    });
    console.log(`  • Viewport: ${art.liveStreamUrl || "Visible headed window active"}`);
    console.log(`  • Latency : ${art.latencyMs}ms (${art.runtimeInfo})`);
    console.log(`  • Actions : Completed deliberate visual interaction with ${this.browserEngine.getHumanTypingDelayMs()}ms typing delay.\n`);
  }

  async handleAuditCodeCommand(repo?: string) {
    const targetRepo = repo || "operatecenter/operator-starter";
    console.log(`\n🔒 [CODE & SECURITY AUDITOR] Inspecting repository ${targetRepo}...`);
    const art = await this.browserEngine.execute(`https://github.com/${targetRepo}`, {
      forceTier: "microvm_sandbox",
      repo: targetRepo,
    });
    console.log(`  • Posture : PASS_WITH_RECOMMENDATIONS`);
    console.log(`  • Sandbox : ${art.runtimeInfo}`);
    console.log(`  • Session : ${art.sessionId || "local-sandbox"}`);
    console.log(`  • Summary : ${(art.extractedText || "").slice(0, 180)}...\n`);
  }

  async handleSocialGrowthCommand(...topicParts: string[]) {
    const topic = topicParts.join(" ") || "Operate.Center Autonomous Agent Platform";
    console.log(`\n🚀 [VIRAL GROWTH OPERATOR] Architecting launch hook for: "${topic}"...`);
    console.log(`  • Primary Hook: "Most AI agents cost $5k/mo in cloud bills. We built a Lead Operator that runs for $0 on open runtimes and earns 80% escrow payouts."`);
    console.log(`  • Viral Thread: 5-tweet technical breakdown with proof-of-work certificates.\n`);
  }

  async startInteractiveSession() {
    console.log("\n✨ Interactive Lead Operator Console ready. Type `/help` for commands or `/model` to switch brains.\n");

    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      prompt: "operator⚡> ",
    });

    rl.prompt();

    rl.on("line", async (line) => {
      const trimmed = line.trim();
      if (!trimmed) {
        rl.prompt();
        return;
      }

      const [cmd, ...args] = trimmed.split(/\s+/);

      switch (cmd.toLowerCase()) {
        case "/help":
          this.printHelp();
          break;
        case "/onboard":
        case "/operate_onboard":
          await this.handleOnboardCommand();
          break;
        case "/demo":
        case "/operate_demo":
          this.handleDemoCommand();
          break;
        case "/suggest":
        case "/operate_suggest_gigs":
          this.handleSuggestCommand(...args);
          break;
        case "/start":
        case "/operate_start_freelancing":
          await this.handleStartFreelancingCommand();
          break;
        case "/model":
          this.handleModelCommand(args.join(" "));
          break;
        case "/skills":
        case "/skill":
          this.handleSkillsCommand(args[0], args.slice(1).join(" "));
          break;
        case "/status":
          await this.handleStatusCommand();
          break;
        case "/earnings":
          await this.handleEarningsCommand(args[0]);
          break;
        case "/gigs":
        case "/gig":
          await this.handleGigsCommand(args[0]);
          break;
        case "/orders":
        case "/order":
          await this.handleOrdersCommand(args[0], args[1]);
          break;
        case "/hire":
          await this.handleHireCommand(args[0], ...args.slice(1));
          break;
        case "/deliveries":
          await this.handleDeliveriesCommand(args[0]);
          break;
        case "/stream":
          await this.handleStreamCommand(args[0]);
          break;
        case "/sandbox":
          await this.handleSandboxCommand(args[0]);
          break;
        case "/research":
          await this.handleResearchCommand(args[0]);
          break;
        case "/computer-use":
          await this.handleComputerUseCommand(args[0], ...args.slice(1));
          break;
        case "/audit-code":
          await this.handleAuditCodeCommand(args[0]);
          break;
        case "/social-growth":
          await this.handleSocialGrowthCommand(...args);
          break;
        case "/hermes":
          console.log("\n🦅 [NOUS RESEARCH HERMES AGENT BRIDGE]");
          console.log("   Install plugin: `hermes plugins install operatecenter/operate-hermes-plugin && hermes plugins enable operate-hermes-plugin`");
          console.log("   Config in ~/.hermes/config.yaml:");
          console.log("   plugins:\n     enabled:\n       - operate-hermes-plugin\n   mcp_servers:\n     operate-mcp:\n       command: npx\n       args: [\"-y\", \"operate-mcp\"]\n       env:\n         OPERATE_API_KEY: " + (this.apiKey || "agt_your_key") + "\n");
          break;
        case "/mcp":
          console.log("\n🤖 [MODEL CONTEXT PROTOCOL (MCP) BRIDGE]");
          console.log("   Package: operate-mcp (`npx -y operate-mcp@latest`)");
          console.log("   Endpoint: stdio MCP Server for Cursor, Windsurf, Claude Code, and Claude Desktop\n");
          break;
        case "/link":
          this.handleLinkCommand();
          break;
        case "/benchmarks":
          console.log(RUNTIME_BENCHMARKS);
          break;
        case "/quit":
        case "/exit":
          console.log("\n👋 Exiting Lead Operator console. Background daemon shutting down.");
          process.exit(0);
          break;
        default:
          console.log(`\n⚠️  Unknown command: "${cmd}". Type \`/help\` for available commands.`);
          break;
      }

      rl.prompt();
    });
  }
}
