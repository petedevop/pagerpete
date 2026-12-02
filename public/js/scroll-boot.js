// @ts-check
/**
 * Classic (non-module) head boot: disable browser scroll restoration before
 * deferred modules run. Without this, a hard refresh paints at top then the
 * browser's late restore snaps back to the previous Y.
 */
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
