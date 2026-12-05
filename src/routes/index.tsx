import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createWalletClient, custom, isAddress, type Address } from "viem";
import { polygon } from "viem/chains";
import { ABI, CONTRACT_ADDRESS } from "@/lib/contract";
import { RPC_URLS, addPolygon, errMsg, findTokenIds, getEth, loadNfts, pub, short, type Nft } from "@/lib/web3";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "MEMEXCORP — NFT Collection, Comicverse & Metaverse on Polygon" },
      { name: "description", content: "Explore the MEMEXCORP NFT collection on Polygon, check your holdings, and step into the Comicverse and XNova Metaverse." },
      { property: "og:title", content: "MEMEXCORP — NFTs, Comicverse & Metaverse" },
      { property: "og:description", content: "The official MEMEXCORP dApp on Polygon: collection, holders metaverse, comicverse and roadmap." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const LINKS = {
  comicverse: "https://memexcorp-comicverse.vercel.app",
  metaverse: "https://xnova-metaverse.vercel.app/",
  holders: "https://oncyber.io/spaces/qyx3d6Ebq1KQYjB77BUn",
  linktree: "https://linktr.ee/memexcorp",
  opensea: "https://opensea.io/collection/memexcorp",
  scan: `https://polygonscan.com/address/${CONTRACT_ADDRESS}`,
};
const openseaItem = (id: number) => `https://opensea.io/assets/matic/${CONTRACT_ADDRESS}/${id}`;
const PAGE = 24;

type Status = { kind: "ok" | "err" | "busy"; text: string } | null;

function Index() {
  const [account, setAccount] = useState<Address | null>(null);
  const [chainOk, setChainOk] = useState(true);
  const [status, setStatus] = useState<Status>(null);
  const [ids, setIds] = useState<number[] | null>(null);
  const [nfts, setNfts] = useState<Record<number, Nft>>({});
  const [balances, setBalances] = useState<Record<number, bigint>>({});
  const [shown, setShown] = useState(PAGE);
  const [mine, setMine] = useState(false);
  const [open, setOpen] = useState<Nft | null>(null);
  const [loadErr, setLoadErr] = useState("");

  useEffect(() => {
    findTokenIds().then(setIds).catch((e) => setLoadErr(errMsg(e)));
    const eth = getEth();
    if (!eth) return;
    eth.request({ method: "eth_accounts" }).then((a) => setAccount((a[0] as Address) ?? null)).catch(() => {});
    eth.request({ method: "eth_chainId" }).then((c) => setChainOk(parseInt(c, 16) === 137)).catch(() => {});
    const onAcc = (a: string[]) => setAccount((a[0] as Address) ?? null);
    const onChain = (c: string) => setChainOk(parseInt(c, 16) === 137);
    eth.on("accountsChanged", onAcc);
    eth.on("chainChanged", onChain);
    return () => { eth.removeListener("accountsChanged", onAcc); eth.removeListener("chainChanged", onChain); };
  }, []);

  // Holder balances for every token
  const refreshBalances = () => {
    if (!account || !ids?.length) return setBalances({});
    pub.readContract({ address: CONTRACT_ADDRESS, abi: ABI, functionName: "balanceOfBatch", args: [ids.map(() => account), ids.map(BigInt)] })
      .then((r) => { const b: Record<number, bigint> = {}; (r as readonly bigint[]).forEach((v, i) => { const id = ids[i]; if (id !== undefined && v > 0n) b[id] = v; }); setBalances(b); })
      .catch(() => {});
  };
  useEffect(refreshBalances, [account, ids]);

  const ownedIds = useMemo(() => Object.keys(balances).map(Number), [balances]);
  const list = mine ? ownedIds : (ids ?? []);
  const visible = list.slice(0, shown);

  useEffect(() => {
    const missing = visible.filter((id) => !nfts[id]);
    if (!missing.length) return;
    loadNfts(missing).then((arr) => setNfts((p) => { const n = { ...p }; arr.forEach((x) => (n[x.id] = x)); return n; })).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible.join(",")]);

  async function connect() {
    const eth = getEth();
    if (!eth) return setStatus({ kind: "err", text: "No wallet found. Install MetaMask or open this site in your wallet's browser." });
    try {
      const a = await eth.request({ method: "eth_requestAccounts" });
      setAccount((a[0] as Address) ?? null);
      await addPolygon();
    } catch (e) { setStatus({ kind: "err", text: errMsg(e) }); }
  }
  async function switchNet() { try { await addPolygon(); setStatus({ kind: "ok", text: "Polygon network ready in your wallet." }); } catch (e) { setStatus({ kind: "err", text: errMsg(e) }); } }

  async function write(functionName: "safeTransferFrom" | "burn", args: unknown[]) {
    const eth = getEth();
    if (!eth || !account) return setStatus({ kind: "err", text: "Connect your wallet first." });
    try {
      if (!chainOk) await addPolygon();
      setStatus({ kind: "busy", text: "Confirm in your wallet…" });
      const wallet = createWalletClient({ account, chain: polygon, transport: custom(eth) });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const hash = await wallet.writeContract({ address: CONTRACT_ADDRESS, abi: ABI, functionName, args } as any);
      setStatus({ kind: "busy", text: `Pending: ${short(hash)}` });
      await pub.waitForTransactionReceipt({ hash });
      setStatus({ kind: "ok", text: `Confirmed: ${hash}` });
      refreshBalances();
    } catch (e) { setStatus({ kind: "err", text: errMsg(e) }); }
  }

  const featured = nfts[ids?.[0] ?? -1];
  const totalPieces = Object.values(nfts).length;

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
          <a href="#top" className="font-display text-xl text-primary sm:text-2xl">MEMEXCORP</a>
          <nav className="hidden gap-6 text-sm text-muted-foreground lg:flex">
            {[["Collection", "#collection"], ["Worlds", "#worlds"], ["Roadmap", "#roadmap"], ["Holders", "#holders"], ["Network", "#network"]].map(([l, h]) => (
              <a key={h} href={h} className="hover:text-foreground">{l}</a>
            ))}
          </nav>
          {account ? (
            <div className="flex items-center gap-2">
              {!chainOk && <button onClick={switchNet} className="rounded-full bg-destructive px-3 py-2 text-xs font-bold text-destructive-foreground">Switch to Polygon</button>}
              <span className="rounded-full border border-border bg-card px-4 py-2 font-mono text-sm">{short(account)}</span>
            </div>
          ) : (
            <button onClick={connect} className="rounded-full bg-primary px-5 py-2 font-bold text-primary-foreground transition hover:scale-105">Connect Wallet</button>
          )}
        </div>
      </header>

      <main id="top" className="mx-auto max-w-6xl px-5 pb-10">
        {/* Hero */}
        <section className="grid items-center gap-10 py-16 md:grid-cols-[1.2fr_1fr]">
          <div>
            <p className="mb-3 text-sm uppercase tracking-[0.3em] text-secondary">ERC-1155 · Polygon</p>
            <h1 className="font-display text-5xl leading-[1.05] sm:text-7xl">Meme culture,<br /><span className="text-primary">on-chain.</span></h1>
            <p className="mt-5 max-w-lg text-lg text-muted-foreground">The official MEMEXCORP collection. Own the art, unlock the Comicverse, and step into the holders-only metaverse.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Cta href={LINKS.opensea} primary>Buy on OpenSea</Cta>
              <Cta href="#collection">View collection</Cta>
              <Cta href={LINKS.holders}>Enter metaverse</Cta>
            </div>
            <div className="mt-10 grid max-w-md grid-cols-3 gap-3">
              <Stat label="NFTs" value={ids ? String(ids.length) : "…"} />
              <Stat label="Network" value="Polygon" />
              <Stat label="You hold" value={account ? String(ownedIds.length) : "—"} />
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-sm">
            <div className="absolute -inset-4 rounded-[2rem] bg-linear-to-br from-primary/40 to-secondary/40 blur-2xl" />
            <div className="relative aspect-square overflow-hidden rounded-[1.75rem] border border-border bg-card">
              {featured?.image ? <img src={featured.image} alt={featured.name} fetchPriority="high" className="h-full w-full object-cover" /> : <div className="h-full w-full animate-pulse bg-muted" />}
            </div>
          </div>
        </section>

        {status && (
          <div className={`mb-6 break-all rounded-xl border p-4 text-sm ${status.kind === "err" ? "border-destructive text-destructive" : status.kind === "ok" ? "border-primary text-primary" : "border-border text-muted-foreground"}`}>{status.text}</div>
        )}

        {/* Collection */}
        <Section id="collection" kicker="The Collection" title="MEMEXCORP NFTs">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-full border border-border bg-card p-1">
              <Tab active={!mine} onClick={() => { setMine(false); setShown(PAGE); }}>All {ids ? `(${ids.length})` : ""}</Tab>
              <Tab active={mine} onClick={() => { if (!account) return void connect(); setMine(true); setShown(PAGE); }}>My NFTs {account ? `(${ownedIds.length})` : ""}</Tab>
            </div>
            <a href={LINKS.opensea} target="_blank" rel="noreferrer" className="text-sm text-muted-foreground hover:text-primary">See full collection on OpenSea ↗</a>
          </div>
          {loadErr && <p className="text-destructive">Couldn't load the collection: {loadErr}</p>}
          {mine && account && ownedIds.length === 0 && <p className="rounded-xl border border-border bg-card p-6 text-center text-muted-foreground">This wallet doesn't hold any MEMEXCORP NFTs yet. <a className="text-primary underline" href={LINKS.opensea} target="_blank" rel="noreferrer">Get one on OpenSea</a>.</p>}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {(ids ? visible : Array.from({ length: 8 }, (_, i) => -1 - i)).map((id) => {
              const n = nfts[id];
              return (
                <button key={id} onClick={() => n && setOpen(n)} className="group overflow-hidden rounded-2xl border border-border bg-card text-left transition hover:-translate-y-1 hover:border-primary">
                  <div className="aspect-square overflow-hidden bg-muted">
                    {n?.image ? <img src={n.image} alt={n.name} loading="lazy" className="h-full w-full object-cover transition group-hover:scale-105" /> : <div className="h-full w-full animate-pulse" />}
                  </div>
                  <div className="p-3">
                    <div className="truncate font-bold">{n?.name ?? (id >= 0 ? `#${id}` : "Loading…")}</div>
                    <div className="mt-1 flex justify-between text-xs text-muted-foreground">
                      <span>#{id >= 0 ? id : "…"}{n?.rarity ? ` · ${n.rarity}` : ""}</span>
                      {balances[id] ? <span className="font-bold text-primary">You own {String(balances[id])}</span> : <span>Supply {n?.supply ?? "…"}</span>}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
          {list.length > shown && (
            <div className="mt-8 text-center"><button onClick={() => setShown((s) => s + PAGE)} className="rounded-full border border-border bg-card px-6 py-3 font-bold hover:border-primary">Load more ({list.length - shown} left)</button></div>
          )}
          <span className="sr-only">{totalPieces} loaded</span>
        </Section>

        {/* Worlds */}
        <Section id="worlds" kicker="Universe" title="Beyond the JPEG">
          <div className="grid gap-5 md:grid-cols-3">
            <World href={LINKS.comicverse} tag="Read" title="MEMEXCORP Comicverse" text="The story behind every character — issues, lore and the heroes of the meme multiverse." />
            <World href={LINKS.metaverse} tag="Explore" title="XNova Metaverse" text="Our open 3D world. Walk the city, meet the community and discover hidden drops." />
            <World href={LINKS.holders} tag="Holders" title="NFT Holders Metaverse" text="An exclusive gallery space on oncyber for MEMEXCORP holders to meet and show off their collection." highlight />
          </div>
        </Section>

        {/* Roadmap */}
        <Section id="roadmap" kicker="Roadmap" title="Where we're going">
          <ol className="relative space-y-6 border-l-2 border-border pl-8">
            {ROADMAP.map((r) => (
              <li key={r.phase} className="relative">
                <span className={`absolute -left-[2.6rem] top-1 grid h-6 w-6 place-items-center rounded-full border-2 text-xs ${r.state === "done" ? "border-primary bg-primary text-primary-foreground" : r.state === "now" ? "border-secondary bg-secondary text-secondary-foreground" : "border-border bg-background"}`}>{r.state === "done" ? "✓" : ""}</span>
                <div className="rounded-2xl border border-border bg-card p-5">
                  <div className="flex flex-wrap items-baseline gap-3"><span className="font-display text-primary">{r.phase}</span><h3 className="text-lg font-bold">{r.title}</h3>{r.state === "now" && <span className="rounded-full bg-secondary px-2 py-0.5 text-xs text-secondary-foreground">In progress</span>}</div>
                  <ul className="mt-3 grid gap-1 text-sm text-muted-foreground sm:grid-cols-2">{r.items.map((i) => <li key={i}>• {i}</li>)}</ul>
                </div>
              </li>
            ))}
          </ol>
        </Section>

        {/* Holder tools */}
        <Section id="holders" kicker="Holders" title="Holder tools">
          <div className="grid gap-6 md:grid-cols-3">
            <Lookup account={account} />
            <TransferCard account={account} onWrite={write} />
            <BurnCard account={account} onWrite={write} />
          </div>
        </Section>

        {/* Network */}
        <Section id="network" kicker="Network" title="Polygon connection">
          <div className="grid gap-6 md:grid-cols-2">
            <Card title="Contract">
              <Row k="Address" v={<a href={LINKS.scan} target="_blank" rel="noreferrer" className="break-all font-mono hover:text-primary">{CONTRACT_ADDRESS} ↗</a>} />
              <Row k="Standard" v="ERC-1155" />
              <Row k="Chain" v="Polygon Mainnet (137)" />
              <Row k="Currency" v="POL" />
            </Card>
            <Card title="RPC endpoints">
              <ul className="space-y-1 font-mono text-sm text-muted-foreground">{RPC_URLS.map((u) => <li key={u} className="break-all">{u}</li>)}</ul>
              <p className="text-xs text-muted-foreground">The site switches to the next endpoint automatically if one is slow.</p>
              <Btn onClick={switchNet}>Add Polygon to my wallet</Btn>
            </Card>
          </div>
        </Section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 py-8 sm:flex-row">
          <div className="font-display text-primary">MEMEXCORP</div>
          <div className="flex flex-wrap justify-center gap-5 text-sm text-muted-foreground">
            <a href={LINKS.linktree} target="_blank" rel="noreferrer" className="hover:text-foreground">Linktree</a>
            <a href={LINKS.opensea} target="_blank" rel="noreferrer" className="hover:text-foreground">OpenSea</a>
            <a href={LINKS.comicverse} target="_blank" rel="noreferrer" className="hover:text-foreground">Comicverse</a>
            <a href={LINKS.metaverse} target="_blank" rel="noreferrer" className="hover:text-foreground">XNova</a>
            <a href={LINKS.scan} target="_blank" rel="noreferrer" className="hover:text-foreground">Polygonscan</a>
          </div>
        </div>
      </footer>

      {open && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-background/85 p-4 backdrop-blur-sm" onClick={() => setOpen(null)}>
          <div className="grid max-h-[90vh] w-full max-w-3xl gap-6 overflow-auto rounded-2xl border border-border bg-card p-5 md:grid-cols-2" onClick={(e) => e.stopPropagation()}>
            {open.animation ? <video src={open.animation} poster={open.image} controls autoPlay loop className="w-full rounded-xl" /> : <img src={open.image} alt={open.name} className="w-full rounded-xl" />}
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3"><h3 className="font-display text-2xl text-primary">{open.name}</h3><button onClick={() => setOpen(null)} aria-label="Close" className="text-2xl text-muted-foreground hover:text-foreground">×</button></div>
              <Row k="Token ID" v={`#${open.id}`} />
              <Row k="Supply" v={open.supply} />
              {open.rarity && <Row k="Scarcity" v={open.rarity} />}
              {open.creator && <Row k="Creator" v={open.creator} />}
              {balances[open.id] && <Row k="You own" v={String(balances[open.id])} />}
              <Cta href={openseaItem(open.id)} primary>View on OpenSea</Cta>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const ROADMAP: { phase: string; title: string; state: "done" | "now" | "next"; items: string[] }[] = [
  { phase: "01", title: "Genesis", state: "done", items: ["Contract deployed on Polygon", "First collection minted on Arweave", "OpenSea collection live", "Community launch"] },
  { phase: "02", title: "Comicverse", state: "done", items: ["MEMEXCORP Comicverse site", "Character lore & story issues", "Holder-only chapters"] },
  { phase: "03", title: "Metaverse", state: "now", items: ["XNova Metaverse world", "Holders gallery on oncyber", "Live community events", "NFT-gated areas"] },
  { phase: "04", title: "Expansion", state: "next", items: ["New character drops", "Holder rewards & airdrops", "Brand collaborations", "Merch for holders"] },
];

function Section({ id, kicker, title, children }: { id: string; kicker: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 py-14">
      <p className="mb-2 text-sm uppercase tracking-[0.3em] text-secondary">{kicker}</p>
      <h2 className="mb-8 font-display text-3xl sm:text-4xl">{title}</h2>
      {children}
    </section>
  );
}
function Cta({ href, primary, children }: { href: string; primary?: boolean; children: ReactNode }) {
  const ext = href.startsWith("http");
  return <a href={href} {...(ext ? { target: "_blank", rel: "noreferrer" } : {})} className={`inline-block rounded-full px-6 py-3 text-center font-bold transition hover:scale-105 ${primary ? "bg-primary text-primary-foreground" : "border border-border bg-card hover:border-primary"}`}>{children}</a>;
}
function Stat({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border border-border bg-card p-3"><div className="font-display text-xl text-primary">{value}</div><div className="text-xs text-muted-foreground">{label}</div></div>;
}
function Tab({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return <button onClick={onClick} className={`rounded-full px-4 py-1.5 text-sm font-bold ${active ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{children}</button>;
}
function World({ href, tag, title, text, highlight }: { href: string; tag: string; title: string; text: string; highlight?: boolean }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={`group flex flex-col rounded-2xl border p-6 transition hover:-translate-y-1 ${highlight ? "border-primary bg-primary/10" : "border-border bg-card hover:border-secondary"}`}>
      <span className="mb-4 w-fit rounded-full bg-secondary px-3 py-1 text-xs font-bold text-secondary-foreground">{tag}</span>
      <h3 className="font-display text-xl">{title}</h3>
      <p className="mt-2 grow text-sm text-muted-foreground">{text}</p>
      <span className="mt-5 font-bold text-primary">Enter ↗</span>
    </a>
  );
}
function Row({ k, v }: { k: string; v: ReactNode }) {
  return <div className="flex justify-between gap-3 text-sm"><span className="shrink-0 text-muted-foreground">{k}</span><span className="min-w-0 text-right">{v}</span></div>;
}
function Card({ title, children }: { title: string; children: ReactNode }) {
  return <div className="rounded-2xl border border-border bg-card p-6"><h3 className="mb-4 font-display text-lg text-primary">{title}</h3><div className="space-y-3">{children}</div></div>;
}
function Field({ label, ...p }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return <label className="block text-sm"><span className="mb-1 block text-muted-foreground">{label}</span><input {...p} className="w-full rounded-lg border border-input bg-background px-3 py-2 outline-hidden focus:ring-2 focus:ring-ring" /></label>;
}
function Btn(p: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...p} className="w-full rounded-lg bg-secondary px-4 py-2.5 font-bold text-secondary-foreground transition hover:opacity-90 disabled:opacity-40" />;
}
const toBig = (v: string) => { try { return BigInt(v || "0"); } catch { return null; } };
type W = (fn: "safeTransferFrom" | "burn", args: unknown[]) => Promise<void>;

function Lookup({ account }: { account: Address | null }) {
  const [id, setId] = useState("0"); const [addr, setAddr] = useState("");
  const [res, setRes] = useState<Record<string, string> | null>(null); const [err, setErr] = useState("");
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
        if (isAddress(who)) out[`Balance of ${short(who)}`] = String(await pub.readContract({ ...base, functionName: "balanceOf", args: [who, tid] }));
      }
      setRes(out);
    } catch (e) { setErr(errMsg(e)); }
  }
  return (
    <Card title="Check a token">
      <Field label="Token ID" value={id} onChange={(e) => setId(e.target.value)} />
      <Field label="Wallet (optional)" value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="0x…" />
      <Btn onClick={run}>Check</Btn>
      {err && <p className="text-sm text-destructive">{err}</p>}
      {res && Object.entries(res).map(([k, v]) => <Row key={k} k={k} v={<span className="font-mono">{v}</span>} />)}
    </Card>
  );
}
function TransferCard({ account, onWrite }: { account: Address | null; onWrite: W }) {
  const [to, setTo] = useState(""); const [id, setId] = useState("0"); const [amt, setAmt] = useState("1");
  const ok = !!account && isAddress(to) && toBig(id) !== null && (toBig(amt) ?? 0n) > 0n;
  return (
    <Card title="Send NFT">
      <Field label="Recipient" value={to} onChange={(e) => setTo(e.target.value)} placeholder="0x…" />
      <div className="grid grid-cols-2 gap-3"><Field label="Token ID" value={id} onChange={(e) => setId(e.target.value)} /><Field label="Amount" value={amt} onChange={(e) => setAmt(e.target.value)} /></div>
      <Btn disabled={!ok} onClick={() => onWrite("safeTransferFrom", [account, to, toBig(id), toBig(amt), "0x"])}>Send</Btn>
    </Card>
  );
}
function BurnCard({ account, onWrite }: { account: Address | null; onWrite: W }) {
  const [id, setId] = useState("0"); const [amt, setAmt] = useState("1");
  const ok = !!account && toBig(id) !== null && (toBig(amt) ?? 0n) > 0n;
  return (
    <Card title="Burn NFT">
      <div className="grid grid-cols-2 gap-3"><Field label="Token ID" value={id} onChange={(e) => setId(e.target.value)} /><Field label="Amount" value={amt} onChange={(e) => setAmt(e.target.value)} /></div>
      <p className="text-xs text-muted-foreground">Burned NFTs are destroyed forever.</p>
      <Btn disabled={!ok} onClick={() => onWrite("burn", [account, toBig(id), toBig(amt)])}>Burn</Btn>
    </Card>
  );
}
