import { uploadCommentImage } from "./media.js";
import {
	clearSession,
	currentUser,
	sessionFetch,
	watchSession,
} from "./session.js";

function showAccount(user) {
	document.querySelector("#board-account span").textContent = user ? (user.display_name || "个人资料") + " · 个人资料" : "QQ 登录 / 注册";
	const avatar = document.querySelector("#board-avatar");
	if (user?.avatar && /^https?:\/\//i.test(user.avatar)) {
		avatar.src = user.avatar;
		avatar.hidden = false;
	} else {
		avatar.hidden = true;
		avatar.removeAttribute("src");
	}
	document.querySelector("#board-logout").hidden = !user;
}
watchSession(showAccount);
document.querySelector("#board-logout").addEventListener("click", () => {
	clearSession(currentUser()?.token);
});

// Detect revoked sessions too. A network failure should not sign anyone out.
function verifySession() {
	const token = currentUser()?.token;
	if (token) {
		sessionFetch("/api/token", {
			cache: "no-store",
			headers: { Authorization: `Bearer ${token}` },
		}).catch(() => {});
	}
}
verifySession();
window.addEventListener("pageshow", (event) => {
	if (event.persisted) verifySession();
});

const config = window.COPPERFIELD_CONFIG || {};
const serverURL = typeof config.serverURL === "string" ? config.serverURL.trim() : "";
const root = document.querySelector("#waline");

if (!serverURL) {
	root.replaceChildren();
	document.querySelector("#setup-message").hidden = false;
} else {
	try {
		const endpoint = new URL(serverURL);
		if (endpoint.protocol !== "https:" && endpoint.hostname !== "localhost") {
			throw new Error("The comment service must use HTTPS.");
		}
		const { init } = await import("./vendor/waline-board.js");
		init({
			el: "#waline",
			serverURL: endpoint.origin,
			path: config.path || "/",
			lang: "zh-CN",
			login: "disable",
			imageUploader: uploadCommentImage,
			pageview: false,
		});
	} catch {
		root.replaceChildren();
		document.querySelector("#setup-message").hidden = false;
	}
}
