"use client";

import { Component, type ReactNode } from "react";

/**
 * Keeps a 3D scene alive when an optional asset (texture, model) fails to load:
 * the failing part renders `fallback` (nothing by default) instead of crashing the whole canvas.
 */
export default class AssetBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(err: unknown) {
    console.warn("[asset] optional asset failed to load", err);
  }

  render() {
    return this.state.failed ? (this.props.fallback ?? null) : this.props.children;
  }
}
