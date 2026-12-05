import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  isAddress,
  type Address,
  type EIP1193Provider,
} from "viem";
import { polygon } from "viem/chains";
import { ABI, CONTRACT_ADDRESS } from "@/lib/contract";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "MEMEXCORP — Polygon dApp" },
      { name: "description", content: "Connect your wallet to view, transfer, burn and mint MEMEXCORP tokens on Polygon." },
      { property: "og:title", content: "MEMEXCORP — Polygon dApp" },
      { property: "og:description", content: "View, transfer, burn and mint MEMEXCORP tokens on Polygon." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const pub = createPublicClient({ chain: polygon, transport: http("https://polygon-rpc.com") });
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const getEth = () => (globalThis as unknown as { ethereum?: EIP1193Provider }).ethereum;
const errMsg = (e: unknown) => {
  const m = e instanceof Error ? ((e as { shortMessage?: string }).shortMessage ?? e.message) : String(e);
  return m.split("\n")[0] ?? "Error";
};

function Index() {
  const [account, setAccount] = useState<Address | null>(null);
  const [chainOk, setChainOk] = useState(true);
  const [name, setName] = useState("MEMEXCORP");
  const [owner, setOwner] = useState<string>("");
  const [status, setStatus] = useState<{ kind: "ok" | "err" | "busy"; text: string } | null>(null);

  useEffect(() => {
    pub.readContract({ address: CONTRACT_ADDRESS, abi: ABI, functionName: "name" }).then((n) => setName(String(n))).catch(() => setName("MEMEXCORP"));
    pub.readContract({ address: CONTRACT_ADDRESS, abi: ABI, functionName: "owner" }).then((o) => setOwner(String(o))).catch(() => {});
    const eth = getEth();
    if (!eth) return;
    eth.request({ method: "eth_accounts" }).then((a) => setAccount((a[0] as Address) ?? null)).catch(() => {});
    eth.request({ method: "eth_chainId" }).then((c) => setChainOk(parseInt(c, 16) === 137)).catch(() => {});
    const onAcc = (a: string[]) => setAccount((a[0] as Address) ?? null);
    const onChain = (c: string) => setChainOk(parseInt(c, 16) === 137);
    eth.on("accountsChanged", onAcc);
    eth.on("chainChanged", onChain);
    return () => {
      eth.removeListener("accountsChanged", onAcc);
      eth.removeListener("chainChanged", onChain);
    };
  }, []);

  async function switchChain() {
    const eth = getEth();
    if (!eth) return;
    try {
      await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x89" }] });
    } catch {
      await eth.request({
        method: "wallet_addEthereumChain",
        params: [{ chainId: "0x89", chainName: "Polygon", nativeCurrency: { name: "POL", symbol: "POL", decimals: 18 }, rpcUrls: ["https://polygon-rpc.com"], blockExplorerUrls: ["https://polygonscan.com"] }],
      });
    }
  }

  async function connect() {
    const eth = getEth();
    if (!eth) {
      setStatus({ kind: "err", text: "No wallet found. Install MetaMask or open this site in your wallet's browser." });
      return;
    }
    try {
      const a = await eth.request({ method: "eth_requestAccounts" });
      setAccount((a[0] as Address) ?? null);
      await switchChain();
    } catch (e) {
      setStatus({ kind: "err", text: errMsg(e) });
    }
  }

  async function write(functionName: string, args: unknown[]) {
    const eth = getEth();
    if (!eth || !account) return setStatus({ kind: "err", text: "Connect your wallet first." });
    try {
      if (!chainOk) await switchChain();
      setStatus({ kind: "busy", text: "Confirm in your wallet…" });
      const wallet = createWalletClient({ account, chain: polygon, transport: custom(eth) });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const hash = await wallet.writeContract({ address: CONTRACT_ADDRESS, abi: ABI, functionName, args } as any);
      setStatus({ kind: "busy", text: `Pending: ${short(hash)}` });
      await pub.waitForTransactionReceipt({ hash });
      setStatus({ kind: "ok", text: `Confirmed: ${hash}` });
    } catch (e) {
      setStatus({ kind: "err", text: errMsg(e) });
    }
  }

  const isOwner = !!account && !!owner && account.toLowerCase() === owner.toLowerCase();

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-5">
        <div className="font-display text-2xl text-primary">MEMEXCORP</div>
        {account ? (
          <div className="flex items-center gap-2">
            {!chainOk && (
              <button onClick={switchChain} className="rounded-full bg-destructive px-4 py-2 text-sm font-bold text-destructive-foreground">Switch to Polygon</button>
            )}
            <span className="rounded-full border border-border bg-card px-4 py-2 font-mono text-sm">{short(account)}</span>
          </div>
        ) : (
          <button onClick={connect} className="rounded-full bg-primary px-5 py-2 font-bold text-primary-foreground transition hover:scale-105">Connect Wallet</button>
        )}
      </header>

      <main className="mx-auto max-w-6xl px-5 pb-20">
        <section className="py-14 text-center">
          <p className="mb-3 text-sm uppercase tracking-[0.3em] text-secondary">Live on Polygon</p>
          <h1 className="font-display text-5xl leading-tight sm:text-7xl">{name}</h1>
          <p className="mx-auto mt-4 max-w-xl text-muted-foreground">Check balances, send, burn and mint your MEMEXCORP tokens straight from your wallet.</p>
          <a href={`https://polygonscan.com/address/${CONTRACT_ADDRESS}`} target="_blank" rel="noreferrer" className="mt-6 inline-block break-all rounded-full border border-border bg-card px-4 py-2 font-mono text-xs text-muted-foreground hover:text-primary">
            {CONTRACT_ADDRESS} ↗
          </a>
        </section>

        {status && (
          <div className={`mb-6 break-all rounded-xl border p-4 text-sm ${status.kind === "err" ? "border-destructive text-destructive" : status.kind === "ok" ? "border-primary text-primary" : "border-border text-muted-foreground"}`}>
            {status.text}
          </div>
        )}

        <div className="grid gap-6 md:grid-cols-2">
          <Lookup account={account} />
          <TransferCard account={account} onWrite={write} />
          <BurnCard account={account} onWrite={write} />
          <MintCard isOwner={isOwner} account={account} onWrite={write} />
        </div>
        {owner && <p className="mt-10 text-center text-xs text-muted-foreground">Contract owner: <span className="font-mono">{owner}</span></p>}
      </main>
    </div>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-lg">
      <h2 className="mb-4 font-display text-xl text-primary">{title}</h2>
      <div className="space-y-3">{children}</div>
    </div>
  );
}
function Field({ label, ...p }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-muted-foreground">{label}</span>
      <input {...p} className="w-full rounded-lg border border-input bg-background px-3 py-2 outline-hidden focus:ring-2 focus:ring-ring" />
    </label>
  );
}
function Btn(p: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...p} className="w-full rounded-lg bg-secondary px-4 py-2.5 font-bold text-secondary-foreground transition hover:opacity-90 disabled:opacity-40" />;
}
const toBig = (v: string) => { try { return BigInt(v || "0"); } catch { return null; } };
type W = (fn: string, args: unknown[]) => Promise<void>;

function Lookup({ account }: { account: Address | null }) {
  const [id, setId] = useState("1");
  const [addr, setAddr] = useState("");
  const [res, setRes] = useState<Record<string, string> | null>(null);
  const [err, setErr] = useState("");
  async function run() {
    setErr(""); setRes(null);
    const tid = toBig(id); const who = addr || account || "";
    if (tid === null) return setErr("Invalid token ID");
    try {
      const base = { address: CONTRACT_ADDRESS, abi: ABI } as const;
      const exists = await pub.readContract({ ...base, functionName: "exists", args: [tid] });
      const out: Record<string, string> = { Exists: exists ? "Yes" : "No" };
      if (exists) {
        out["Total supply"] = String(await pub.readContract({ ...base, functionName: "totalSupply", args: [tid] }));
        out["URI"] = String(await pub.readContract({ ...base, functionName: "uri", args: [tid] }));
        if (isAddress(who)) out[`Balance of ${short(who)}`] = String(await pub.readContract({ ...base, functionName: "balanceOf", args: [who, tid] }));
      }
      setRes(out);
    } catch (e) { setErr(errMsg(e)); }
  }
  return (
    <Card title="Token Lookup">
      <Field label="Token ID" value={id} onChange={(e) => setId(e.target.value)} />
      <Field label="Wallet address (optional, defaults to yours)" value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="0x…" />
      <Btn onClick={run}>Check</Btn>
      {err && <p className="text-sm text-destructive">{err}</p>}
      {res && <dl className="space-y-1 text-sm">{Object.entries(res).map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-muted-foreground">{k}</dt><dd className="min-w-0 break-all text-right font-mono">{v}</dd></div>)}</dl>}
    </Card>
  );
}

function TransferCard({ account, onWrite }: { account: Address | null; onWrite: W }) {
  const [to, setTo] = useState(""); const [id, setId] = useState("1"); const [amt, setAmt] = useState("1");
  const ok = !!account && isAddress(to) && toBig(id) !== null && (toBig(amt) ?? 0n) > 0n;
  return (
    <Card title="Send Tokens">
      <Field label="Recipient" value={to} onChange={(e) => setTo(e.target.value)} placeholder="0x…" />
      <div className="grid grid-cols-2 gap-3"><Field label="Token ID" value={id} onChange={(e) => setId(e.target.value)} /><Field label="Amount" value={amt} onChange={(e) => setAmt(e.target.value)} /></div>
      <Btn disabled={!ok} onClick={() => onWrite("safeTransferFrom", [account, to, toBig(id), toBig(amt), "0x"])}>Send</Btn>
    </Card>
  );
}

function BurnCard({ account, onWrite }: { account: Address | null; onWrite: W }) {
  const [id, setId] = useState("1"); const [amt, setAmt] = useState("1");
  const ok = !!account && toBig(id) !== null && (toBig(amt) ?? 0n) > 0n;
  return (
    <Card title="Burn Tokens">
      <div className="grid grid-cols-2 gap-3"><Field label="Token ID" value={id} onChange={(e) => setId(e.target.value)} /><Field label="Amount" value={amt} onChange={(e) => setAmt(e.target.value)} /></div>
      <p className="text-xs text-muted-foreground">Burned tokens are destroyed forever.</p>
      <Btn disabled={!ok} onClick={() => onWrite("burn", [account, toBig(id), toBig(amt)])}>Burn</Btn>
    </Card>
  );
}

function MintCard({ isOwner, account, onWrite }: { isOwner: boolean; account: Address | null; onWrite: W }) {
  const [uri, setUri] = useState(""); const [supply, setSupply] = useState("1000");
  const [roy, setRoy] = useState(""); const [pct, setPct] = useState("5");
  const ok = !!account && uri.length > 0 && (toBig(supply) ?? 0n) > 0n && isAddress(roy || account) && Number(pct) >= 0;
  return (
    <Card title="Mint New Token">
      <p className="text-xs text-muted-foreground">{isOwner ? "You are the contract owner." : "Only the owner or an authorized minter can mint."}</p>
      <Field label="Metadata URI" value={uri} onChange={(e) => setUri(e.target.value)} placeholder="ipfs://…" />
      <Field label="Supply" value={supply} onChange={(e) => setSupply(e.target.value)} />
      <div className="grid grid-cols-2 gap-3"><Field label="Royalty wallet" value={roy} onChange={(e) => setRoy(e.target.value)} placeholder="Your wallet" /><Field label="Royalty %" value={pct} onChange={(e) => setPct(e.target.value)} /></div>
      <Btn disabled={!ok} onClick={() => onWrite("mint", [uri, toBig(supply), roy || account, Number(pct)])}>Mint</Btn>
    </Card>
  );
}
