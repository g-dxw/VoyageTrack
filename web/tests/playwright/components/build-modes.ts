// Exercise each scenario against the shipped Svelte build. Opt in to a second
// pass with development diagnostics when debugging compiler-specific behavior.
export const componentDevModes = process.env.WANDERER_TEST_BOTH_BUILDS === 'true' ? [true, false] : [false];
