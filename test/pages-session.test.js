import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { uploadImage } from "../frontend/public/media.js";
import {
	currentUser,
	sessionFetch,
	USER_KEY,
	watchSession,
} from "../frontend/public/session.js";

function login(seconds) {
	const exp = Math.floor(Date.now() / 1000) + seconds;
	const token = `header.${btoa(JSON.stringify({ exp }))}.signature`;
	localStorage.setItem(USER_KEY, JSON.stringify({ token }));
	return token;
}

describe("board session", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
		const records = new Map();
		vi.stubGlobal("localStorage", {
			getItem: (key) => records.get(key) ?? null,
			setItem: (key, value) => records.set(key, value),
			removeItem: (key) => records.delete(key),
		});
		vi.stubGlobal("window", new EventTarget());
		vi.stubGlobal("document", new EventTarget());
		vi.stubGlobal(
			"StorageEvent",
			class extends Event {
				constructor(type, options) {
					super(type);
					Object.assign(this, { newValue: null }, options);
				}
			},
		);
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it("clears expired credentials and account metadata before the editor loads, preserving drafts", () => {
		login(-1);
		localStorage.setItem("WALINE_USER_META", '{"nick":"Alice"}');
		localStorage.setItem("WALINE_COMMENT_BOX_EDITOR", "draft");
		expect(currentUser()).toBeNull();
		expect(localStorage.getItem(USER_KEY)).toBeNull();
		expect(localStorage.getItem("WALINE_USER_META")).toBeNull();
		expect(localStorage.getItem("WALINE_COMMENT_BOX_EDITOR")).toBe("draft");
	});

	it("updates the header and editor in the same tab at expiry even for a full 30-day session", () => {
		const token = login(30 * 86400);
		const render = vi.fn();
		const editor = vi.fn();
		window.addEventListener("storage", editor);
		watchSession(render);
		vi.advanceTimersByTime(30 * 86400000 - 1);
		expect(render).toHaveBeenLastCalledWith({ token });
		vi.advanceTimersByTime(1);
		expect(render).toHaveBeenLastCalledWith(null);
		expect(editor).toHaveBeenCalledWith(
			expect.objectContaining({
				key: USER_KEY,
				storageArea: localStorage,
				newValue: null,
			}),
		);
	});

	it("reschedules after a different tab logs in and checks again on wake", () => {
		login(10);
		const render = vi.fn();
		watchSession(render);
		const token = login(60);
		window.dispatchEvent(new StorageEvent("storage", { key: USER_KEY }));
		vi.advanceTimersByTime(11000);
		expect(render).toHaveBeenLastCalledWith({ token });
		vi.setSystemTime(Date.now() + 60000);
		document.dispatchEvent(new Event("visibilitychange"));
		expect(render).toHaveBeenLastCalledWith(null);
	});

	it("logs out on an authenticated upload rejection, but not on a transient failure", async () => {
		const token = login(60);
		vi.stubGlobal(
			"fetch",
			vi
				.fn()
				.mockResolvedValueOnce(new Response(null, { status: 503 }))
				.mockResolvedValueOnce(new Response(null, { status: 401 })),
		);
		const blob = new Blob(["image"], { type: "image/webp" });
		await expect(uploadImage(blob, token)).rejects.toThrow("上传失败");
		expect(currentUser()).toEqual({ token });
		await expect(uploadImage(blob, token)).rejects.toThrow("重新登录");
		expect(currentUser()).toBeNull();
	});

	it("does not discard a newer login when an earlier comment is rejected", async () => {
		const token = login(60);
		vi.stubGlobal("fetch", async () => new Response(null, { status: 401 }));
		const pending = sessionFetch("/api/comment", {
			method: "POST",
			headers: { Authorization: `Bearer ${token}` },
		});
		const replacement = login(120);
		await expect(pending).rejects.toThrow("重新登录");
		expect(currentUser()).toEqual({ token: replacement });
	});
});
