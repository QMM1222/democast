import {defineConfig} from 'vitest/config';

// Multiple browser and FFmpeg processes already run within one test file.
export default defineConfig({test:{maxWorkers:2}});
