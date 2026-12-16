interface IdentifiableUser {
    id: string;
    name: string;
    email: string;
    discordUsername?: string | null;
    role?: string | null;
}

export function identifyUser(user: IdentifiableUser): void {
    if (window.rybbit?.getUserId() === user.id) return;
    window.rybbit?.identify(user.id, {
        username: user.discordUsername ?? user.name,
        name: user.name,
        email: user.email,
        ...(user.role ? { role: user.role } : {}),
    });
}

export function clearIdentifiedUser(): void {
    if (window.rybbit?.getUserId()) window.rybbit.clearUserId();
}
