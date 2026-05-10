"use strict";
/**
 * LinkedIn Bot - NEAR Bridge Status
 *
 * Monitors NEAR bridge (Rainbow Bridge) status and posts updates to LinkedIn.
 */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_cron_1 = __importDefault(require("node-cron"));
const axios_1 = __importDefault(require("axios"));
const CONFIG = {
    linkedinToken: process.env.LINKEDIN_TOKEN || "",
    linkedinPersonId: process.env.LINKEDIN_PERSON_ID || "",
    checkInterval: parseInt(process.env.CHECK_INTERVAL || "60"),
};
async function fetchBridgeStatus() {
    try {
        // Query Rainbow Bridge status
        const response = await fetch("https://rainbowbridge.app/api/status", {
            headers: { "Accept": "application/json" },
        }).catch(() => null);
        if (response?.ok) {
            const data = await response.json();
            return {
                isOperational: data.status === "operational",
                lastChecked: new Date().toISOString(),
                ethNearDirection: data.eth_near || "operational",
                nearEthDirection: data.near_eth || "operational",
                avgTransferTime: data.avg_time || "15 min",
                totalVolume24h: data.volume_24h || 0,
            };
        }
        // Fallback: check NEAR RPC for bridge contract health
        const nearRes = await fetch("https://rpc.mainnet.near.org", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                jsonrpc: "2.0",
                id: "bridge-bot",
                method: "query",
                params: {
                    request_type: "view_account",
                    finality: "final",
                    account_id: "client.bridge.near",
                },
            }),
        });
        const nearData = await nearRes.json();
        const isOperational = !nearData?.error;
        return {
            isOperational,
            lastChecked: new Date().toISOString(),
            ethNearDirection: isOperational ? "operational" : "degraded",
            nearEthDirection: isOperational ? "operational" : "degraded",
            avgTransferTime: "15 min",
            totalVolume24h: 0,
        };
    }
    catch (err) {
        console.error("[BRIDGE] Error fetching status:", err);
        return {
            isOperational: false,
            lastChecked: new Date().toISOString(),
            ethNearDirection: "down",
            nearEthDirection: "down",
            avgTransferTime: "unknown",
            totalVolume24h: 0,
        };
    }
}
async function postToLinkedIn(content) {
    try {
        await axios_1.default.post("https://api.linkedin.com/v2/ugcPosts", {
            author: `urn:li:person:${CONFIG.linkedinPersonId}`,
            lifecycleState: "PUBLISHED",
            specificContent: {
                "com.linkedin.ugc.ShareContent": {
                    shareCommentary: { text: content },
                    shareMediaCategory: "NONE",
                },
            },
            visibility: { "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC" },
        }, {
            headers: {
                Authorization: `Bearer ${CONFIG.linkedinToken}`,
                "Content-Type": "application/json",
            },
        });
        console.log("[LINKEDIN] Post published");
    }
    catch (err) {
        console.error("[LINKEDIN] Error:", err.response?.data || err.message);
    }
}
let lastStatus = null;
async function checkAndPost() {
    const status = await fetchBridgeStatus();
    // Only post on status change or every 6 hours
    const shouldPost = !lastStatus ||
        lastStatus.isOperational !== status.isOperational ||
        lastStatus.ethNearDirection !== status.ethNearDirection;
    if (shouldPost) {
        const emoji = status.isOperational ? "🟢" : "🔴";
        const content = `${emoji} NEAR Bridge Status Update

Status: ${status.isOperational ? "✅ Operational" : "⚠️ Issues Detected"}
ETH → NEAR: ${status.ethNearDirection.toUpperCase()}
NEAR → ETH: ${status.nearEthDirection.toUpperCase()}
Avg Transfer Time: ${status.avgTransferTime}
Last Checked: ${new Date(status.lastChecked).toLocaleString()}

#NEAR #Bridge #DeFi #Web3`;
        await postToLinkedIn(content);
        lastStatus = status;
    }
    console.log(`[BRIDGE] Checked: ${status.isOperational ? "OK" : "ISSUES"}`);
}
// Run immediately
checkAndPost();
// Schedule periodic checks
node_cron_1.default.schedule(`*/${CONFIG.checkInterval} * * * *`, checkAndPost);
console.log(`✅ LinkedIn NEAR Bridge Bot started`);
console.log(`   Check interval: ${CONFIG.checkInterval} minutes`);
