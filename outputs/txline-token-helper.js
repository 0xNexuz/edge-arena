import {
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "https://esm.sh/@solana/web3.js@1.98.2";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  createAssociatedTokenAccountInstruction,
  getAssociatedTokenAddressSync,
} from "https://esm.sh/@solana/spl-token@0.4.14";

const CONFIG = {
  mainnet: {
    rpcUrls: [
      "https://solana-rpc.publicnode.com",
      "https://api.mainnet-beta.solana.com",
    ],
    apiOrigin: "https://txline.txodds.com",
    programId: "9ExbZjAapQww1vfcisDmrngPinHTEfpjYRWMunJgcKaA",
    txlTokenMint: "Zhw9TVKp68a1QrftncMSd6ELXKDtpVMNuMGr1jNwdeL",
  },
  devnet: {
    rpcUrls: [
      "https://api.devnet.solana.com",
    ],
    apiOrigin: "https://txline-dev.txodds.com",
    programId: "6pW64gN1s2uqjHkn1unFeEjAwJkPGHoppGvS715wyP2J",
    txlTokenMint: "4Zao8ocPhmMgq7PdsYWyxvqySMGx7xb9cMftPMkEokRG",
  },
};

let walletProvider = null;
let walletPublicKey = "";
let guestJwt = "";

const $ = (selector) => document.querySelector(selector);

const networkEl = $("#network");
const serviceLevelEl = $("#service-level");
const customRpcEl = $("#custom-rpc");
const walletStatus = $("#wallet-status");
const jwtStatus = $("#jwt-status");
const txSigEl = $("#tx-sig");
const leaguesEl = $("#leagues");
const apiTokenEl = $("#api-token");
const helperLog = $("#helper-log");

function apiOrigin() {
  return CONFIG[networkEl.value].apiOrigin;
}

function activeConfig() {
  return CONFIG[networkEl.value];
}

function rpcCandidates() {
  const custom = customRpcEl.value.trim();
  return [
    ...(custom ? [custom] : []),
    ...activeConfig().rpcUrls,
  ];
}

async function getWorkingConnection() {
  const failures = [];

  for (const rpcUrl of rpcCandidates()) {
    try {
      const connection = new Connection(rpcUrl, "confirmed");
      await connection.getLatestBlockhash("confirmed");
      return { connection, rpcUrl };
    } catch (error) {
      failures.push(`${rpcUrl}: ${formatError(error)}`);
    }
  }

  throw new Error(`No working Solana RPC found.\n\n${failures.join("\n\n")}`);
}

function setLog(message) {
  helperLog.textContent = message;
}

function formatError(error) {
  if (!error) return "Unknown error";
  const details = [
    error.message,
    error.code ? `code: ${error.code}` : "",
    error.name ? `name: ${error.name}` : "",
    error.logs ? `logs:\n${error.logs.join("\n")}` : "",
  ].filter(Boolean);
  return details.join("\n");
}

function explorerUrl(signature) {
  const cluster = networkEl.value === "devnet" ? "?cluster=devnet" : "";
  return `https://explorer.solana.com/tx/${signature}${cluster}`;
}

async function waitForSignature(connection, signature, latest) {
  const confirmation = await connection.confirmTransaction(
    {
      signature,
      blockhash: latest.blockhash,
      lastValidBlockHeight: latest.lastValidBlockHeight,
    },
    "confirmed"
  );

  if (confirmation.value.err) {
    throw new Error(`Transaction failed: ${JSON.stringify(confirmation.value.err)}`);
  }
}

async function lookupSignature(connection, signature) {
  const status = await connection.getSignatureStatus(signature, {
    searchTransactionHistory: true,
  });
  return status.value;
}

function findWallet() {
  if (window.phantom?.solana) return window.phantom.solana;
  if (window.solflare) return window.solflare;
  if (window.solana?.isPhantom) return window.solana;
  return null;
}

function bytesToBase64(bytes) {
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary);
}

function parseLeagues(value) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => Number(item));
}

function extractToken(data) {
  if (typeof data === "string" && data.trim()) return data.trim();
  if (!data || typeof data !== "object") return "";

  const candidates = [
    data.token,
    data.apiToken,
    data.api_token,
    data.xApiToken,
    data.x_api_token,
    data.key,
    data.data?.token,
    data.data?.apiToken,
  ];

  return candidates.find((item) => typeof item === "string" && item.trim()) || "";
}

async function connectWallet() {
  walletProvider = findWallet();

  if (!walletProvider) {
    setLog("No Solana wallet was found. Open this page in the browser where Phantom or Solflare is installed.");
    return;
  }

  const response = await walletProvider.connect();
  walletPublicKey = response.publicKey?.toString() || walletProvider.publicKey?.toString() || "";
  walletStatus.textContent = walletPublicKey || "Connected";

  const { connection, rpcUrl } = await getWorkingConnection();
  const lamports = await connection.getBalance(new PublicKey(walletPublicKey), "confirmed");
  const sol = lamports / 1_000_000_000;

  setLog(
    `Wallet connected.\nAddress: ${walletPublicKey}\nRPC: ${rpcUrl}\n${networkEl.value} balance: ${sol.toFixed(5)} SOL\nNext, fetch a guest JWT.`
  );
}

async function getGuestJwt() {
  const response = await fetch(`${apiOrigin()}/auth/guest/start`, {
    method: "POST",
  });

  if (!response.ok) {
    throw new Error(`Guest JWT request failed with ${response.status}`);
  }

  const data = await response.json();
  guestJwt = data.token;
  jwtStatus.textContent = `${guestJwt.slice(0, 18)}...`;
  setLog("Guest JWT fetched.\nNext, create the free subscription tx or paste an existing txSig.");
}

async function subscribeFreeTier() {
  if (!walletProvider) {
    await connectWallet();
  }

  const config = activeConfig();
  const { connection, rpcUrl } = await getWorkingConnection();
  const user = new PublicKey(walletPublicKey);
  const programId = new PublicKey(config.programId);
  const txlTokenMint = new PublicKey(config.txlTokenMint);
  const serviceLevel = Number(serviceLevelEl.value);
  const durationWeeks = 4;

  setLog(`Preparing TxLINE subscription transaction...\nRPC: ${rpcUrl}`);

  const balance = await connection.getBalance(user, "confirmed");
  if (balance < 3_000_000) {
    setLog(
      `Not enough ${networkEl.value} SOL to send the transaction.\nBalance: ${(balance / 1_000_000_000).toFixed(6)} SOL\nYou need a small amount for fees and possibly token-account rent.`
    );
    return;
  }

  if (networkEl.value === "devnet" && serviceLevel !== 1) {
    setLog("Devnet docs only document service level 1. Switch to mainnet for level 12.");
    return;
  }

  const [tokenTreasuryPda] = PublicKey.findProgramAddressSync(
    [new TextEncoder().encode("token_treasury_v2")],
    programId
  );

  const tokenTreasuryVault = getAssociatedTokenAddressSync(
    txlTokenMint,
    tokenTreasuryPda,
    true,
    TOKEN_2022_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID
  );

  const [pricingMatrixPda] = PublicKey.findProgramAddressSync(
    [new TextEncoder().encode("pricing_matrix")],
    programId
  );

  const userTokenAccount = getAssociatedTokenAddressSync(
    txlTokenMint,
    user,
    false,
    TOKEN_2022_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID
  );

  const data = new Uint8Array(11);
  data.set([254, 28, 191, 138, 156, 179, 183, 53], 0);
  new DataView(data.buffer).setUint16(8, serviceLevel, true);
  data[10] = durationWeeks;

  const transaction = new Transaction();

  const userAta = await connection.getAccountInfo(userTokenAccount);
  if (!userAta) {
    setLog("Your TxL token account does not exist yet. The helper will include a Token-2022 associated token account creation instruction.");
    transaction.add(
      createAssociatedTokenAccountInstruction(
        user,
        userTokenAccount,
        user,
        txlTokenMint,
        TOKEN_2022_PROGRAM_ID,
        ASSOCIATED_TOKEN_PROGRAM_ID
      )
    );
  }

  transaction.add(
    new TransactionInstruction({
      programId,
      keys: [
        { pubkey: user, isSigner: true, isWritable: true },
        { pubkey: pricingMatrixPda, isSigner: false, isWritable: false },
        { pubkey: txlTokenMint, isSigner: false, isWritable: false },
        { pubkey: userTokenAccount, isSigner: false, isWritable: true },
        { pubkey: tokenTreasuryVault, isSigner: false, isWritable: true },
        { pubkey: tokenTreasuryPda, isSigner: false, isWritable: false },
        { pubkey: TOKEN_2022_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
        { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      ],
      data,
    })
  );

  setLog("Transaction built. Check your wallet popup and approve only if it shows the expected TxLINE subscription.");

  let signature = "";
  let latest = null;
  if (walletProvider.signAndSendTransaction) {
    latest = await connection.getLatestBlockhash("finalized");
    transaction.feePayer = user;
    transaction.recentBlockhash = latest.blockhash;

    const result = await walletProvider.signAndSendTransaction(transaction);
    signature = result.signature || result;
  } else if (walletProvider.signTransaction) {
    latest = await connection.getLatestBlockhash("finalized");
    transaction.feePayer = user;
    transaction.recentBlockhash = latest.blockhash;

    const signed = await walletProvider.signTransaction(transaction);
    signature = await connection.sendRawTransaction(signed.serialize(), {
      skipPreflight: true,
      maxRetries: 5,
      preflightCommitment: "confirmed",
    });
  } else {
    setLog("Wallet does not support transaction signing. Try Phantom or Solflare.");
    return;
  }

  setLog(`Transaction sent.\ntxSig: ${signature}\nWaiting for confirmation...`);

  try {
    await waitForSignature(connection, signature, latest);
  } catch (error) {
    const status = await lookupSignature(connection, signature);
    if (!status) {
      throw error;
    }

    if (status.err) {
      throw new Error(`Transaction found but failed: ${JSON.stringify(status.err)}`);
    }
  }

  txSigEl.value = signature;
  leaguesEl.value = "";
  setLog(
    `Free-tier subscription transaction confirmed.\ntxSig: ${signature}\nExplorer: ${explorerUrl(signature)}\nNow click Sign and activate token.`
  );
}

async function activateToken() {
  if (!walletProvider) {
    await connectWallet();
  }

  if (!guestJwt) {
    await getGuestJwt();
  }

  const txSig = txSigEl.value.trim();
  const leagues = parseLeagues(leaguesEl.value);

  if (!txSig) {
    setLog("Paste the subscription transaction signature first. TxLINE needs it to prove your wallet subscription.");
    return;
  }

  if (!walletProvider.signMessage) {
    setLog("Your wallet connected, but it does not expose signMessage. Try Phantom or Solflare.");
    return;
  }

  const messageString = `${txSig}:${leagues.join(",")}:${guestJwt}`;
  const encoded = new TextEncoder().encode(messageString);
  const signed = await walletProvider.signMessage(encoded, "utf8");
  const signatureBytes = signed.signature || signed;
  const walletSignature = bytesToBase64(signatureBytes);

  const response = await fetch(`${apiOrigin()}/api/token/activate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${guestJwt}`,
    },
    body: JSON.stringify({
      txSig,
      walletSignature,
      leagues,
    }),
  });

  const raw = await response.text();
  let data = raw;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = raw;
  }

  if (!response.ok) {
    apiTokenEl.value = raw || "(empty response)";
    setLog(`Activation failed with ${response.status}.\nRaw response:\n${raw || "(empty response)"}`);
    return;
  }

  const token = extractToken(data);

  if (!token) {
    apiTokenEl.value = raw || "(empty response)";
    setLog(
      `Activation endpoint returned HTTP ${response.status}, but no token was found.\nRaw response:\n${raw || "(empty response)"}\n\nThis usually means TxLINE accepted the request but did not return a token for this txSig/JWT pair, or the endpoint returns the token in a different field.`
    );
    return;
  }

  apiTokenEl.value = token;
  setLog("API token activated. Use it as X-Api-Token in EdgeArena.");
}

$("#connect-wallet").addEventListener("click", () => {
  connectWallet().catch((error) => setLog(formatError(error)));
});

$("#get-jwt").addEventListener("click", () => {
  getGuestJwt().catch((error) => setLog(formatError(error)));
});

$("#subscribe-free").addEventListener("click", () => {
  subscribeFreeTier().catch((error) => setLog(formatError(error)));
});

$("#activate-token").addEventListener("click", () => {
  activateToken().catch((error) => setLog(formatError(error)));
});
