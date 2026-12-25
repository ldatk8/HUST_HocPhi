import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  outputFileTracingRoot: path.resolve(process.cwd(), ".."),
  outputFileTracingIncludes: {
    "/api/curricula/[code]": [
      "data/normalized/programs_master.json",
      "data/normalized/curricula/*.json",
    ],
    "/api/courses/[code]": [
      "data/normalized/programs_master.json",
      "data/normalized/courses/course_details.json",
    ],
    "/api/timetable": [
      "data/normalized/programs_master.json",
      "data/normalized/timetable/*.json",
    ],
    "/hoc-bong": [
      "data/normalized/programs_master.json",
      "data/normalized/scholarships/*.json",
    ],
    "/nganh/[code]": [
      "data/normalized/programs_master.json",
      "data/normalized/curricula/*.json",
      "data/normalized/scholarships/*.json",
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
