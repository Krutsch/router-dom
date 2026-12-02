export interface NavigationCallbacks {
    base: string;
    canRoute(pathname: string): boolean;
    onNavigate(url: string, event: NavigateEvent, state: unknown): Promise<void> | void;
    getAnchorState(anchor: HTMLAnchorElement): unknown;
}
export declare function setupNavigation(nextCallbacks: NavigationCallbacks): {
    navigation: Navigation;
    detach(): void;
};
