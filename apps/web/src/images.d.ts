// @sveltejs/enhanced-img only types imports that end in `?enhanced`, not ones with options before it.
declare module "*&enhanced" {
    import type { Picture } from "@sveltejs/enhanced-img";

    const value: Picture;
    export default value;
}
