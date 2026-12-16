// +layout.ts
import '#lib/i18n/index.ts';
import { SIDEBAR_COOKIE_NAME } from '#lib/components/ui/sidebar/constants.ts';
import { readSiteSettings } from '#lib/server/site_settings.ts';
import { defaultSiteSettings } from '#lib/models/site_settings.ts';
import type { LayoutServerLoad } from './$types';
import { ORIGIN } from "$app/env/private";
import type { InstanceSettings } from '#lib/models/instance_settings.ts';
import type { Settings } from '#lib/models/settings.ts';
import { ANNOUNCEMENT_COOKIE } from '#lib/util/instance_util.ts';
import { notifications_index } from '#lib/stores/notification_store.ts';
import type { AuthRecord } from 'pocketbase';
import { homepageEditorPermission } from '#lib/server/homepage_admin.ts';
import { operationsPermissions as readOperationsPermissions } from '#lib/server/operations.ts';

// The page works without these settings, so a failure only hides them.
async function instance_settings_show(locals: App.Locals): Promise<InstanceSettings> {
	try {
		// The about text can be long and only the landing page needs it.
		const { about, ...instance } = await locals.pb.collection('instance_settings').getOne<InstanceSettings>('instancesetting', {
			requestKey: null,
			signal: AbortSignal.timeout(3000)
		})
		return instance
	} catch (e) {
		console.warn('Failed to load the instance settings', e)
		return {}
	}
}

export const load: LayoutServerLoad = async ({ locals, fetch, cookies }) => {
	const instancePromise = instance_settings_show(locals)
	const sitePromise = readSiteSettings(locals).catch(() => null)

	let homepageEditorUserID: string | null = null;
	let operationsPermissions = { userId: locals.user?.id ?? null, canOperate: false, canReview: false };
	let operationsPermissionError = false;
	if (locals.user?.id && locals.pb.authStore.isValid) {
		try { operationsPermissions = { userId: locals.user.id, ...await readOperationsPermissions(locals.pb) }; }
		catch { operationsPermissionError = true; }
	}
	if (locals.user?.id && locals.pb.authStore.isValid) {
		try {
			if (await homepageEditorPermission(locals.pb)) homepageEditorUserID = locals.user.id;
		} catch {
			// A permission service failure hides only this optional navigation entry.
		}
	}
	let notifications
	if (locals.user?.id) {
		notifications = await notifications_index({ recipient: locals.user.actor }, 1, 10, fetch);
	}
	const loadedSite = await sitePromise;
	const siteSettings = loadedSite ?? defaultSiteSettings();
	const siteAdminUserID = siteSettings.canManageSite && locals.pb.authStore.isValid && locals.user?.id === locals.pb.authStore.record?.id ? locals.user?.id ?? null : null;
	// Legacy API clients may still store personal map data. Never include the old
	// provider key or location in page data or republish them as site defaults.
	const { tiandituKey, mapFocus, location, terrain, tilesets, ...personal } = (locals.settings ?? {}) as Settings;
	const settings = locals.settings ? { ...personal, behavior: { allowAutoGeolocate: personal.behavior?.allowAutoGeolocate ?? false } } : null;
	return { sidebarOpen: cookies.get(SIDEBAR_COOKIE_NAME) !== "false", siteSettings, siteAdminUserID, siteSettingsUnavailable: !loadedSite, settings: settings as Settings, user: locals.user as AuthRecord, notifications, origin: ORIGIN, homepageEditorUserID, operationsPermissions, operationsPermissionError, instance: await instancePromise, dismissedAnnouncement: cookies.get(ANNOUNCEMENT_COOKIE) }
}
