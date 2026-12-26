import nextJest from "next/jest.js";

// Compiles tests the way Next compiles the app, "@/..." imports included.
const createJestConfig = nextJest({ dir: "./" });

export default createJestConfig({ testEnvironment: "node" });
