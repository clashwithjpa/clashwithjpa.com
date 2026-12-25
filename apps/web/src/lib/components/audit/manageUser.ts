import { createContext } from "svelte";

export const [getManageUser, setManageUser] = createContext<(userId: string) => void>();
