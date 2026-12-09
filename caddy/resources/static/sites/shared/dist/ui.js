// src/ts/ui.ts
var e = null;
function t(t) {
	return e && e.isConnected && (e.dataset.pos ?? "bottom-right") === t || (e = document.querySelector(".toast-region"), e || (e = document.createElement("div"), document.body.appendChild(e)), e.className = "toast-region" + (t === "top-right" ? " toast-region-top" : "") + (t === "top-center" || t === "bottom-center" ? " toast-region-center" : ""), e.dataset.pos = t), e;
}
function n(e, n = {}) {
	let { type: r = "info", title: i, timeout: a = 4e3, position: o = "bottom-right" } = n, s = document.createElement("div");
	if (s.className = `toast toast-${r}`, i) {
		let t = document.createElement("div");
		if (i) {
			let e = document.createElement("div");
			e.className = "toast-title", e.textContent = i, t.appendChild(e);
		}
		let n = document.createElement("div");
		n.className = "toast-body", n.textContent = e, t.appendChild(n), s.appendChild(t);
	}
	t(o).appendChild(s);
	let c = () => {
		s.remove();
	};
	return a > 0 && setTimeout(c, a), {
		el: s,
		dismiss: c
	};
}
function r(e) {
	e.addEventListener("click", (t) => {
		t.target === e && e.close();
	});
}
function i(e, t) {
	e.addEventListener("click", (n) => {
		let r = n.target.closest(".tab");
		r && e.contains(r) && (e.querySelectorAll(".tab").forEach((e) => e.classList.remove("is-active")), r.classList.add("is-active"), t?.(r));
	});
}
export { r as initModal, i as initTabs, n as toast };
