#!/usr/bin/env python3
"""Two real WebSocket clients against an isolated local Wrangler Worker only.

Requires Python 3 and websocket-client. Creates disposable accounts and a room.
Does not simulate Worker or Durable Object behavior and never opens a microphone.
"""
import argparse
import json
import secrets
import time
from http.cookies import SimpleCookie
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler, ProxyHandler

import websocket


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def check(condition, message):
    if not condition:
        raise RuntimeError(message)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--origin", default="http://127.0.0.1:8787")
    args = parser.parse_args()
    u = urlsplit(args.origin)
    if (u.scheme not in ("http", "https") or u.hostname not in ("127.0.0.1", "localhost", "::1")
            or u.username or u.password or u.path not in ("", "/") or u.query or u.fragment):
        parser.error("Only a local disposable Worker is supported. Never run against production.")
    origin = args.origin.rstrip("/")
    ws_origin = ("wss" if u.scheme == "https" else "ws") + "://" + u.netloc
    opener = build_opener(ProxyHandler({}), NoRedirect())
    token = secrets.token_hex(5)
    names = ["qa_a_" + token, "qa_b_" + token]

    class Client:
        def __init__(self, name):
            self.name = name
            self.cookie = None

        def api(self, path, body=None, status=200, expected=None):
            headers = {"Accept": "application/json"}
            if self.cookie:
                headers["Cookie"] = self.cookie
            if body is not None:
                headers.update({"Content-Type": "application/json", "Origin": origin,
                                "X-Larpie-Expected-User": expected if expected is not None else (self.name if self.cookie else "-")})
            request = Request(origin + path, headers=headers,
                              data=None if body is None else json.dumps(body).encode())
            try:
                response = opener.open(request, timeout=12)
            except HTTPError as error:
                response = error
            with response:
                actual = response.code
                check(actual == status, f"{path}: expected HTTP {status}, got {actual}")
                cookie = SimpleCookie()
                cookie.load(response.headers.get("Set-Cookie", ""))
                if "__Host-larpie" in cookie:
                    self.cookie = "__Host-larpie=" + cookie["__Host-larpie"].value
                raw = response.read()
                return json.loads(raw) if raw else None

        def connect(self, room, invite):
            return websocket.create_connection(
                ws_origin + "/api/room/" + room, timeout=10, origin=origin,
                cookie=self.cookie, subprotocols=["larpie-v2", "invite." + invite, "user." + self.name],
                http_proxy_host=None)

    def send(ws, **data):
        ws.send(json.dumps(data))

    def wait(ws, kind, predicate=lambda frame: True, seconds=12):
        end = time.monotonic() + seconds
        while time.monotonic() < end:
            ws.settimeout(max(0.05, end - time.monotonic()))
            try:
                raw = ws.recv()
            except websocket.WebSocketTimeoutException:
                break
            check(bool(raw), "WebSocket closed while waiting for " + kind)
            frame = json.loads(raw)
            if frame.get("type") == kind and predicate(frame):
                return frame
        raise RuntimeError("Timed out waiting for " + kind)

    a, b = (Client(name) for name in names)
    sockets = []
    try:
        print("Creating disposable accounts", flush=True)
        for client in (a, b):
            data = client.api("/api/auth/signup", {"username": client.name, "password": secrets.token_urlsafe(24)}, 200)
            check(data["user"] == client.name, "Incorrect signup identity")
            check(client.api("/api/auth/session")["user"] == client.name, "Incorrect session identity")
        item = {"type": "movie", "id": "tt1254207", "tmdb": "10378", "title": "Big Buck Bunny", "episode": []}
        print("Checking account guard and profile persistence", flush=True)
        a.api("/api/profile-actions/entry", {"item": item, "state": "want"}, 409, expected=b.name)
        check(not a.api("/api/profile/me")["entries"], "Stale request changed a library")
        a.api("/api/profile-actions/entry", {"item": item, "state": "want"})
        a.api("/api/profile-actions/settings", {"public": False})
        b.api("/api/profile/" + a.name, status=404)
        check(len(a.api("/api/profile/me")["entries"]) == 1, "Privacy toggle lost library")
        a.api("/api/profile-actions/settings", {"public": True})
        check(len(b.api("/api/profile/" + a.name)["entries"]) == 1, "Public list missing")
        a.api("/api/friends", {"target": b.name, "action": "request"})
        friends = b.api("/api/friends", {"target": a.name, "action": "accept"})["people"]
        check(any(p["name"] == a.name and p["state"] == "friends" for p in friends), "Friendship missing")
        print("Checking actual room upgrades and server messages", flush=True)
        room = a.api("/api/rooms", {}, 201)
        wa = a.connect(room["id"], room["invite"]); sockets.append(wa)
        me = wait(wa, "welcome")["you"]
        wb = b.connect(room["id"], room["invite"]); sockets.append(wb)
        peer = wait(wb, "welcome")["you"]
        check(me != peer, "Duplicate socket identity")
        wait(wa, "presence", lambda f: len(f["members"]) == 2)
        wait(wb, "presence", lambda f: len(f["members"]) == 2)
        send(wa, type="chat", text="local phase 6 smoke")
        msg = wait(wb, "chat", lambda f: f["text"] == "local phase 6 smoke")
        send(wb, type="reaction", id=msg["id"], emoji="👍")
        wait(wa, "reaction", lambda f: f["id"] == msg["id"] and f["reactions"][0]["count"] == 1)
        send(wa, type="playback", media=item, position=12, playing=False)
        wait(wb, "state", lambda f: f["state"]["position"] == 12)
        send(wa, type="host-transfer", target=peer)
        wait(wb, "presence", lambda f: f["host"] == peer)
        send(wb, type="playback", media=item, position=20, playing=False)
        wait(wa, "state", lambda f: f["state"]["position"] == 20)
        send(wb, type="voice", active=True, muted=True)
        wait(wa, "presence", lambda f: any(p["id"] == peer and p["voice"] for p in f["members"]))
        ice = b.api("/api/ice/" + room["id"], {})
        check(isinstance(ice.get("iceServers"), list) and bool(ice["iceServers"]), "Missing ICE configuration")
        send(wa, type="voice", active=True, muted=True)
        wait(wb, "presence", lambda f: any(p["id"] == me and p["voice"] for p in f["members"]))
        send(wa, type="signal", to=peer, signal={"candidate": {"candidate": "candidate:local-smoke"}})
        wait(wb, "signal", lambda f: f["from"] == me)
        b.api("/api/auth/logout", {}, 409, expected=a.name)
        check(b.api("/api/auth/session")["user"] == b.name, "Stale logout revoked the wrong account")
        b.api("/api/auth/logout", {})
        wait(wa, "presence", lambda f: len(f["members"]) == 1)
        b.api("/api/profile/me", status=401)
        print("PASS: account/privacy/friendship/room/signaling/revocation. Actual audio NOT tested.")
    finally:
        for ws in sockets:
            try:
                ws.close(timeout=1)
            except Exception:
                pass


if __name__ == "__main__":
    main()
