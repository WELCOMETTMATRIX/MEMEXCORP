import { createPublicClient, fallback, http, type EIP1193Provider } from "viem";
import { polygon } from "viem/chains";
import { ABI, CONTRACT_ADDRESS } from "./contract";

export const RPC_URLS = [
  "https://polygon-bor-rpc.publicnode.com",
  "https://polygon-rpc.com",
  "https://polygon.drpc.org",
  "https://1rpc.io/matic",
];

export const pub = createPublicClient({
  chain: polygon,
  batch: { multicall: true },
  transport: fallback(RPC_URLS.map((u) => http(u, { timeout: 12_000 }))),
});

export const getEth = () => (globalThis as unknown as { ethereum?: EIP1193Provider }).ethereum;
export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
export const errMsg = (e: unknown) => {
  const m = e instanceof Error ? ((e as { shortMessage?: string }).shortMessage ?? e.message) : String(e);
  return m.split("\n")[0] ?? "Error";
};

export async function addPolygon() {
  const eth = getEth();
  if (!eth) throw new Error("No wallet found. Install MetaMask or open this site in your wallet's browser.");
  try {
    await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x89" }] });
  } catch {
    await eth.request({
      method: "wallet_addEthereumChain",
      params: [{ chainId: "0x89", chainName: "Polygon Mainnet", nativeCurrency: { name: "POL", symbol: "POL", decimals: 18 }, rpcUrls: RPC_URLS, blockExplorerUrls: ["https://polygonscan.com"] }],
    });
  }
}

export type Nft = { id: number; name: string; image: string; animation?: string; supply: string; rarity?: string; creator?: string };

const base = { address: CONTRACT_ADDRESS, abi: ABI } as const;

/** Find every existing token ID by scanning in chunks until a whole chunk is empty. */
export async function findTokenIds(): Promise<number[]> {
  const ids: number[] = [];
  const CHUNK = 200;
  for (let start = 0; start < 5000; start += CHUNK) {
    const r = await pub.multicall({
      contracts: Array.from({ length: CHUNK }, (_, i) => ({ ...base, functionName: "exists" as const, args: [BigInt(start + i)] as const })),
    });
    let found = 0;
    r.forEach((x, i) => { if (x.result === true) { ids.push(start + i); found++; } });
    if (found === 0) break;
  }
  return ids;
}

export async function loadNfts(ids: number[]): Promise<Nft[]> {
  const [uris, sups] = await Promise.all([
    pub.multicall({ contracts: ids.map((id) => ({ ...base, functionName: "uri" as const, args: [BigInt(id)] as const })) }),
    pub.multicall({ contracts: ids.map((id) => ({ ...base, functionName: "totalSupply" as const, args: [BigInt(id)] as const })) }),
  ]);
  return Promise.all(ids.map(async (id, i) => {
    const uri = String(uris[i]?.result ?? "").replace("ipfs://", "https://ipfs.io/ipfs/");
    const supply = String(sups[i]?.result ?? "?");
    try {
      const m = (await (await fetch(uri)).json()) as { name?: string; image?: string; animation_url?: string; attributes?: { trait_type: string; value: string }[] };
      const attr = (t: string) => m.attributes?.find((a) => a.trait_type === t)?.value;
      const nft: Nft = { id, name: m.name ?? `MEMEX #${id}`, image: (m.image ?? "").replace("ipfs://", "https://ipfs.io/ipfs/"), supply };
      if (m.animation_url) nft.animation = m.animation_url;
      const r = attr("Scarcity"); if (r) nft.rarity = r;
      const c = attr("Creator"); if (c) nft.creator = c;
      return nft;
    } catch {
      return { id, name: `MEMEX #${id}`, image: "", supply };
    }
  }));
}
