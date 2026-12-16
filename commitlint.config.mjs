/**
 * git-cliff builds the version bump and the changelog from these commits, so a message that fails here is one it would drop.
 *
 * @type {import("@commitlint/types").UserConfig}
 */
export default {
    extends: ["@commitlint/config-conventional"],
};
