"""Deliver committed alarm notices to connected clients for the same owner."""

import contextlib
from collections import defaultdict
from queue import Empty, Full, Queue
from threading import Lock

_listeners: dict[str, set[Queue]] = defaultdict(set)
_lock = Lock()


def subscribe(owner):
    queue = Queue(maxsize=128)
    with _lock:
        _listeners[owner].add(queue)
    return queue


def unsubscribe(owner, queue):
    with _lock:
        members = _listeners.get(owner)
        if members:
            members.discard(queue)
            if not members:
                del _listeners[owner]


def publish(owner, notice):
    with _lock:
        for queue in _listeners.get(owner, ()):
            try:
                queue.put_nowait(notice)
            except Full:
                # The DB remains authoritative. Tell the client to catch up.
                with contextlib.suppress(Empty):
                    queue.get_nowait()
                queue.put_nowait({**notice, "refresh_history": True})
