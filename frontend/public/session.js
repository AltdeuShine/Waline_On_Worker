// Waline's editor reads these same records via VueUse useStorage.
export const USER_KEY = "WALINE_USER";
const META_KEY = "WALINE_USER_META";

function storedUser() {
	try {
		const user = JSON.parse(localStorage.getItem(USER_KEY));
		return typeof user?.token === "string" && user.token ? user : null;
	} catch {
		return null;
	}
}

// Only schedule local expiry here. The Worker verifies the signature and account.
function expiresAt(token) {
	try {
		const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
		const { exp } = JSON.parse(atob(payload));
		if (Number.isFinite(exp)) return exp * 1000;
	} catch {
		// Let /api/token decide whether an unfamiliar token is valid.
	}
	return Infinity;
}

function removeRecord(key) {
	const oldValue = localStorage.getItem(key);
	if (oldValue === null) return;
	localStorage.removeItem(key);
	// Native storage events only reach other tabs. Update the mounted editor too.
	window.dispatchEvent(
		new StorageEvent("storage", { key, oldValue, storageArea: localStorage }),
	);
}

export function clearSession(token) {
	// An earlier request may finish after a new login in another tab.
	if (!token || storedUser()?.token !== token) return;
	// Waline also caches the signed-in nickname and email in the guest form.
	removeRecord(META_KEY);
	removeRecord(USER_KEY);
}

export function currentUser() {
	const user = storedUser();
	if (user && expiresAt(user.token) <= Date.now()) {
		clearSession(user.token);
		return null;
	}
	return user;
}

export async function sessionFetch(url, options) {
	const response = await fetch(url, options);
	const auth = options?.headers?.Authorization;
	if (response.status === 401 && auth?.startsWith("Bearer ")) {
		clearSession(auth.slice(7));
		throw new Error("登录已失效，请重新登录。");
	}
	return response;
}

export function watchSession(render) {
	let timer;
	function sync() {
		clearTimeout(timer);
		const user = storedUser();
		if (!user) return render(null);
		const delay = expiresAt(user.token) - Date.now();
		// clearSession dispatches a storage event that renders the signed-out state.
		if (delay <= 0) return clearSession(user.token);
		render(user);
		// A fresh 30-day JWT outlives the maximum browser timeout.
		if (Number.isFinite(delay))
			timer = setTimeout(sync, Math.min(delay, 2147483647));
	}
	window.addEventListener("storage", (event) => {
		if (event.key === USER_KEY || event.key === null) sync();
	});
	window.addEventListener("pageshow", sync);
	document.addEventListener("visibilitychange", () => {
		if (!document.hidden) sync();
	});
	sync();
}
