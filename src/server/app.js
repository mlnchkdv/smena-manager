import { bookmarkPageRouter } from './bookmark-page-routes.js';
import { researchRouter } from './research-routes.js';
import { requestSignal } from './request-signal.js';
import { integrationRouter } from './integration-routes.js';
import { publicLinksManagementRouter, anonymousPublicLinksRouter } from './public-links-routes.js';
import { publicApiRouter, publicApiError } from './public-api-routes.js';
import { searchWorkspace } from '../shared/workspace-search.js';
import { searchKnowledge } from './knowledge-search-query.js';
import { whiteboardCatalogProjection, restoreWhiteboardBodies } from './whiteboard-catalog.js';
import express from 'express';
import crypto from 'node:crypto';
import { reportProviderError, safeProviderError } from './provider-safety.js';
import { getWorkspaceAccessProfiles as getAccessProfiles, requireAuth, requireRole } from './auth.js';
import {
  createWorkspace,
  listUserWorkspaces,
  setWorkspaceArchived,
  requireWorkspace,
  workspaceDirectoryEntries,
  workspaceForFileLink,
} from './workspace-directory.js';
import { readKnowledgeCatalog, knowledgeCoreCatalog } from './knowledge-catalog.js';
import { replaceKnowledgeCatalog } from './knowledge-catalog-write.js';
import { readKnowledgeCatalogPage } from './knowledge-catalog-pages.js';
import { applyKnowledgeCatalogDelta } from './knowledge-catalog-delta.js';
import { updateKnowledgeTrash } from './knowledge-trash.js';
import {
  readKnowledgeMigration,
  readKnowledgeSearchStatus,
  rebuildKnowledgeSearch,
  startKnowledgeMigration,
  stepKnowledgeMigration,
} from './knowledge-migration.js';
import { withCatalogRequest, inWorkspace } from './workspace-context.js';
import { dispatchWorkspaceAutomation, runWorkspaceAutomationBatch } from './workspace-automation.js';
import { authRouter } from './auth-routes.js';
import {
  createWorkspaceBackup,
  importPortableWorkspace,
  getWorkspaceDatabase,
  getWorkspaceFileCatalogPage,
  getWorkspaceStatus,
  listWorkspaceBackups,
  mutateWorkspaceDatabase,
  mutateWorkspaceMetadata,
  tryMutateWorkspaceFiles,
  restoreWorkspaceBackup,
  RevisionConflictError,
  queryWorkspaceGraph,
} from './workspace-store.js';
import { fileRouter, renderHtmlFilePreview } from './file-routes.js';
import { WORKSPACE_TRANSPORT_MAX_BYTES } from '../shared/workspace-size.js';
import { HTTP_SECURITY_HEADERS } from '../shared/http-security.js';
import { bindAccessProfiles, memberForProfile } from '../shared/member-identity.js';
import { tryMutateWorkspaceFileRemoval } from './file-removal-patch.js';
import { restoreUnauthorizedChanges } from '../shared/workspace-permissions.js';
import { clearWorkspaceContent } from '../shared/empty-workspace.js';
import { getStorageProvider } from './storage/index.js';
import { requireCronSecret } from './cron-auth.js';
import { runDueReminderSweep } from './due-reminders.js';
import { cleanupPushSubscriptions, publicPushConfig, removePushSubscription, upsertPushSubscription } from './push-subscriptions.js';
import { emailAuthorizationStatus, runDailyEmailDigest } from './email-notifications.js';
import {
  claimNotificationTestCooldown,
  deliverWorkspaceNotifications,
  retryNotificationOutbox,
  notificationDeliveryStatus,
  recordNotificationCronRun,
} from './notification-delivery.js';
import { runNotificationCleanup } from './notification-cleanup.js';
import { notificationRecipient } from '../shared/notification-model.js';
import { DOCUMENT_NAMES, WORKSPACE_DOCUMENTS, workspaceCoreData } from '../shared/workspace-documents.js';
import { getWorkspaceDocument, replaceWorkspaceDocument } from './workspace-document-store.js';
import { listAuthSessions, revokeAuthSession, revokeOtherAuthSessions } from './auth-session-store.js';
import { runAutomaticWorkspaceBackup } from './automatic-backups.js';
import { evaluateAutomationRun, evaluateOperationalHealth } from './operational-health.js';
import { systemIncidentObservations } from '../shared/system-incidents.js';
import { notifyAdministratorsAboutSystemIssue } from './system-alerts.js';
import { mergeClientWorkspace, permissionError, projectWorkspace } from './workspace-policy.js';
import { applyFileCatalogChanges } from '../shared/file-catalog.js';
import { fileCatalogVersion } from './file-catalog-version.js';
import { completeCatalogCascade } from './file-catalog-query.js';
import { fileExportRouter } from './file-export-routes.js';
import { canEditProject, canReadProject, trashProject, trashProjectId } from '../shared/project-access.js';
import { whiteboardHash, whiteboardVersions } from './whiteboard-history.js';
import { whiteboardOf } from '../shared/project-whiteboard.js';
import { canReadWhiteboard, whiteboardDocument, legacyWhiteboard } from '../shared/whiteboards.js';
import { validateDocumentInput } from '../shared/workspace-schema.js';
import { collectRetainedFiles, retainDetachedFile, sweepAbandonedUploads } from './file-retention.js';
import { setSessionCookie } from './session-cookie.js';
import { applyPersonalSettings } from '../shared/personal-settings.js';
import { writeRecoveryBundle } from './recovery-bundle.js';
import { sendOwnTestNotification } from './test-notification.js';
import { workspaceRevisionEtag } from '../shared/revision-etag.js';
import { getKnowledgeVersion, knowledgeVersionPage } from './knowledge-versions.js';
import { readKnowledgeNote, patchKnowledgeNote } from './knowledge-note-store.js';
import { readKnowledgeGovernance, writeKnowledgeGovernance } from './knowledge-governance-store.js';
import { readKnowledgeIntake, writeKnowledgeIntake, readKnowledgeIntakeQueue } from './knowledge-intake-store.js';
import { readProjectWorkflow, writeProjectWorkflow } from './project-workflow-store.js';
import { readProjectAutomations, writeProjectAutomations, previewProjectAutomations } from './project-automations-store.js';
import { knowledgeActor } from './knowledge-access.js';
import { configureReverseProxy } from './reverse-proxy.js';
import { readKnowledgeImports, startKnowledgeImport, controlKnowledgeImport, appendKnowledgeImport, prepareKnowledgeImport } from './knowledge-import-store.js';
import { knowledgeInspectionRouter } from './knowledge-inspection-routes.js';

export const app = express();

configureReverseProxy(app);
app.disable('x-powered-by');
app.use((request, response, next) => {
  request.requestId = crypto.randomUUID();
  request.startedAt = Date.now();
  response.setHeader('X-Request-ID', request.requestId);
  response.setHeader('Cache-Control', 'no-store');
  for (const [name, value] of Object.entries(HTTP_SECURITY_HEADERS)) response.setHeader(name, value);
  next();
});
app.use(express.json({ limit: WORKSPACE_TRANSPORT_MAX_BYTES }));

app.get('/api/health', (_request, response) => {
  response.json({
    status: 'ok',
    service: 'smena-manager',
    release: process.env.SMENA_RELEASE || null,
    runtime: process.env.VERCEL ? 'vercel' : 'node',
    timestamp: new Date().toISOString(),
  });
});

async function runWorkspaceAutomation() {
  const startedAt = Date.now();
  try {
    const reminders = await runDueReminderSweep({ enqueueOnly: true });
    const digest = await runDailyEmailDigest({ enqueueOnly: true }).catch(error => {
      reportProviderError('[Email digest]', error);
      return { delivered: 0, error: 'delivery_failed' };
    });
    const cleanup = await runNotificationCleanup();
    const pushCleanup = await cleanupPushSubscriptions();
    const abandonedUploads = await sweepAbandonedUploads({ storage: getStorageProvider(), load: getWorkspaceDatabase, mutate: mutateWorkspaceDatabase }).catch(
      () => ({ error: 'upload_cleanup_failed' }),
    );
    const fileCleanup = await collectRetainedFiles({ storage: getStorageProvider(), load: getWorkspaceDatabase, mutate: mutateWorkspaceDatabase }).catch(
      () => ({ error: 'cleanup_failed' }),
    );
    const backup = await runAutomaticWorkspaceBackup().catch(error => {
      reportProviderError('[Automatic backup]', error);
      return { error: 'backup_failed' };
    });
    const outbox = await retryNotificationOutbox();
    const { status: cronStatus, issues } = evaluateAutomationRun({ digest, backup, fileCleanup, abandonedUploads, outbox });
    await recordNotificationCronRun({ status: cronStatus, reminders, outbox, digest, cleanup, pushCleanup, abandonedUploads, fileCleanup, backup }).catch(
      error => {
        reportProviderError('[Notifications] Cron diagnostics', error);
      },
    );
    await getWorkspaceDatabase({ fields: ['notifs', '_notificationOutbox'] })
      .then(incidentData =>
        notifyAdministratorsAboutSystemIssue(issues, {
          observations: systemIncidentObservations({ status: cronStatus, digest, backup, fileCleanup, abandonedUploads, outbox }, incidentData, startedAt),
        }),
      )
      .catch(error => reportProviderError('[System alert]', error));
    return { status: cronStatus, reminders, outbox, digest, cleanup, pushCleanup, abandonedUploads, fileCleanup, backup };
  } catch (error) {
    await recordNotificationCronRun({ status: 'failed' }).catch(() => undefined);
    await notifyAdministratorsAboutSystemIssue(['Daily automation failed']).catch(() => undefined);
    throw error;
  }
}

app.get('/api/cron/reminders', requireCronSecret, async (request, response, next) => {
  try {
    const scopes = ['default', ...(await workspaceDirectoryEntries()).map(entry => entry.id)];
    if (request.query.workspace) {
      if (typeof request.query.workspace !== 'string' || !scopes.includes(request.query.workspace))
        return response.status(404).json({ error: 'Workspace not found.' });
      return response.json(await inWorkspace(request.query.workspace, runWorkspaceAutomation));
    }
    const workspaces = await runWorkspaceAutomationBatch(scopes, {
      run: runWorkspaceAutomation,
      dispatch: process.env.VERCEL ? dispatchWorkspaceAutomation : null,
      failed: error => reportProviderError('[Workspace automation]', error),
    });
    const primary = workspaces[0];
    response.json({ ...primary, status: workspaces.every(item => item.status === 'ok') ? 'ok' : 'degraded', workspaces });
  } catch (error) {
    next(error);
  }
});

app.get('/api/cron/status', requireCronSecret, async (_request, response, next) => {
  try {
    response.json({ status: 'ok', email: await emailAuthorizationStatus(), push: publicPushConfig() });
  } catch (error) {
    next(error);
  }
});

app.use('/api/auth', authRouter);
app.get('/api/monitor/readiness', async (request, response, next) => {
  try {
    const { monitorAuthorized, monitorReadiness } = await import('./monitor-readiness.js');
    if (!monitorAuthorized(request)) return response.sendStatus(404);
    const result = await monitorReadiness();
    response.status(result.status === 'ready' ? 200 : 503).json(result);
  } catch (error) {
    next(error);
  }
});
app.use('/api/v1', publicApiRouter);
app.use('/api/v1', publicApiError);
app.use('/api/public', anonymousPublicLinksRouter);
app.post('/api/files/catalog/query', (_request, response, next) => {
  response.locals.catalogStart = performance.now();
  withCatalogRequest(next);
});
app.get('/api/workspaces', (_request, response, next) => {
  response.locals.directoryStart = performance.now();
  withCatalogRequest(next);
});
app.get('/api/files/:id/content', (_request, response, next) => {
  response.locals.fileReadStart = performance.now();
  withCatalogRequest(next);
});
app.get('/api/workspace', (request, _response, next) => {
  if (request.get('x-smena-file-catalog') === 'demand' && /^[\w-]{1,180}$/.test(request.get('x-smena-open-file') || '')) return withCatalogRequest(next);
  next();
});
app.use('/api', requireAuth);
app.get('/api/workspaces', async (request, response, next) => {
  try {
    const authenticated = performance.now();
    const session = request.query.session === '1';
    const selected = session && (await workspaceForFileLink(request.query.fileWorkspace, request.user, request.configuredProfiles, request.workspaceSnapshot));
    const workspaces = selected ? [selected] : await listUserWorkspaces(request.user, request.configuredProfiles, request.workspaceSnapshot);
    response.setHeader(
      'Server-Timing',
      `auth;dur=${(authenticated - response.locals.directoryStart).toFixed(1)}, directory;dur=${(performance.now() - authenticated).toFixed(1)}`,
    );
    response.json(session ? { user: request.user, workspaces, ...(selected ? { partial: true } : {}) } : { workspaces });
  } catch (error) {
    next(error);
  }
});
app.post('/api/workspaces/:id/archive', async (request, response, next) => {
  try {
    await setWorkspaceArchived(request.user, request.params.id, request.body?.archived !== false);
    response.json({ workspaces: await listUserWorkspaces(request.user, request.configuredProfiles) });
  } catch (error) {
    next(error);
  }
});
import { destinationConsent } from './public-destination.js';
app.use('/api', requireWorkspace);
app.use('/api', destinationConsent);
app.use('/api/integrations', integrationRouter);
app.use('/api/public-links', publicLinksManagementRouter);
app.post('/api/workspaces', requireRole('admin', 'editor'), async (request, response, next) => {
  try {
    response.status(201).json({ workspace: await createWorkspace(request.user, request.body, request.configuredProfiles) });
  } catch (error) {
    next(error);
  }
});
app.use('/api', (request, response, next) => {
  const send = response.json.bind(response);
  response.json = body => {
    if (body?.data && Array.isArray(body.data.projects) && Array.isArray(body.data.tasks)) {
      body = { ...body, data: projectWorkspace(workspaceCoreData(bindAccessProfiles(body.data, getAccessProfiles())), request.user) };
      if (request.get('x-smena-knowledge') === 'demand') body = { ...body, data: knowledgeCoreCatalog(body.data) };
      if (request.get('x-smena-whiteboards') === 'demand') body = { ...body, ...whiteboardCatalogProjection(body.data) };
      const catalogMode = request.get('x-smena-file-catalog');
      if (request.query.fileCatalog === 'pages' || ['pages', 'demand'].includes(catalogMode)) {
        const { files, ...core } = body.data;
        body = {
          ...body,
          data: core,
          fileCatalog: { total: files.length, ...(catalogMode === 'demand' ? { mode: 'demand' } : { token: fileCatalogVersion(files) }) },
        };
      }
    }
    return send(body);
  };
  next();
});
app.use('/api/files/exports', fileExportRouter);
app.use('/api/files', fileRouter);
app.get('/api/html-previews/:id', renderHtmlFilePreview);
app.use('/api/bookmark-pages', bookmarkPageRouter);
app.use('/api/research', researchRouter);
app.use('/api/storage/inspection', knowledgeInspectionRouter);

app.post('/api/graph/query', async (request, response, next) => {
  try {
    response.json(await queryWorkspaceGraph(request.user, request.body));
  } catch (error) {
    next(error);
  }
});

app.get('/api/auth/me', (request, response) => {
  response.json({ user: request.user });
});

app.get('/api/readiness', requireRole('admin'), async (request, response, next) => {
  try {
    const [workspace, backups, notifications] = await Promise.all([getWorkspaceStatus(), listWorkspaceBackups(), notificationDeliveryStatus()]);
    const operational = evaluateOperationalHealth({ ...notifications, workspace });
    const lastBackup =
      backups
        .map(item => item.createdAt)
        .filter(Boolean)
        .sort()
        .at(-1) || null;
    if (!lastBackup || Date.now() - Date.parse(lastBackup) > 36 * 3600000) operational.issues.push({ code: 'backup_stale', severity: 'critical' });
    const ready = !operational.issues.some(item => item.severity === 'critical');
    response.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'degraded', requestId: request.requestId, operational, lastBackup, workspace });
  } catch (error) {
    next(error);
  }
});

app.get('/api/preferences', async (request, response, next) => {
  try {
    const data = request.workspaceSnapshot;
    const member = memberForProfile(bindAccessProfiles(data, getAccessProfiles()), request.user);
    response.json({ preferences: data._userPrefs?.[member?.id] || {} });
  } catch (error) {
    next(error);
  }
});

app.put('/api/preferences', async (request, response, next) => {
  try {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const current = await getWorkspaceDatabase({ fields: ['members', 'revision'] });
      const member = memberForProfile(bindAccessProfiles(current, getAccessProfiles()), request.user);
      if (!member) throw permissionError('profile');
      try {
        const mutate = request.get('x-smena-file-catalog') === 'demand' ? mutateWorkspaceMetadata : mutateWorkspaceDatabase;
        const data = await mutate(database => applyPersonalSettings(database, member.id, request.body), current.revision, {
          role: 'admin',
          scope: 'preferences',
          memberId: member.id,
        });
        const preferences = data._userPrefs?.[member.id] || {};
        if (request.get('Prefer') === 'return=minimal' && request.body.preferences && Object.keys(request.body).length === 1) {
          const savedMember = data.members.find(entry => entry.id === member.id);
          return response.json({
            preferences,
            previousRevision: current.revision,
            revision: data.revision,
            member: { id: member.id, locale: savedMember.locale, timeZone: savedMember.timeZone },
          });
        }
        return response.json({ data, preferences });
      } catch (error) {
        if (error.code !== 'REVISION_CONFLICT' || attempt === 2) throw error;
      }
    }
  } catch (error) {
    next(error);
  }
});

app.get('/api/auth/sessions', async (request, response, next) => {
  try {
    response.json({ sessions: await listAuthSessions(request.user.id, request.sessionId) });
  } catch (error) {
    next(error);
  }
});

app.delete('/api/auth/sessions/others', async (request, response, next) => {
  try {
    const revoked = await revokeOtherAuthSessions(request.user.id, request.sessionId);
    response.json({ revoked, sessions: await listAuthSessions(request.user.id, request.sessionId) });
  } catch (error) {
    next(error);
  }
});

app.delete('/api/auth/sessions/:sessionId', async (request, response, next) => {
  try {
    const revoked = await revokeAuthSession(request.user.id, request.params.sessionId);
    if (!revoked) {
      response.status(404).json({ error: 'Session not found.', code: 'SESSION_NOT_FOUND' });
      return;
    }
    response.json({ revoked: 1, current: request.params.sessionId === request.sessionId });
  } catch (error) {
    next(error);
  }
});

app.delete('/api/auth/session', async (request, response, next) => {
  try {
    await revokeAuthSession(request.user.id, request.sessionId);
    setSessionCookie(response, '');
    response.json({ revoked: 1 });
  } catch (error) {
    next(error);
  }
});

app.get('/api/push/config', (_request, response) => {
  response.json(publicPushConfig());
});

app.get('/api/notifications/android', async (request, response, next) => {
  try {
    const data = projectWorkspace(bindAccessProfiles(request.workspaceSnapshot || (await getWorkspaceDatabase()), getAccessProfiles()), request.user);
    const latest = data.notifs.reduce((time, n) => (!n.read && Number.isSafeInteger(n.at) ? Math.max(time, n.at) : time), 0);
    response.set('Cache-Control', 'private, no-store').json({ latest });
  } catch (error) {
    next(error);
  }
});
app.get('/api/notifications/delivery-status', requireRole('admin'), async (_request, response, next) => {
  try {
    const [notifications, workspace] = await Promise.all([notificationDeliveryStatus(), getWorkspaceStatus()]);
    response.json({ ...notifications, workspace, operational: evaluateOperationalHealth({ ...notifications, workspace }) });
  } catch (error) {
    next(error);
  }
});

app.post('/api/notifications/review', requireRole('admin'), async (request, response, next) => {
  try {
    const { reviewNotificationQueue } = await import('./notification-review.js');
    await mutateWorkspaceDatabase(data => reviewNotificationQueue(data, request.body || {}, request.user.id), request.body?.revision, {
      role: 'admin',
      outboxWorker: true,
    });
    response.json(await notificationDeliveryStatus());
  } catch (error) {
    next(error);
  }
});

app.post('/api/notifications/retry', requireRole('admin'), async (_request, response, next) => {
  try {
    const result = await retryNotificationOutbox();
    response.json({ result, ...(await notificationDeliveryStatus()) });
  } catch (error) {
    next(error);
  }
});

app.post('/api/notifications/test', requireRole('admin'), async (request, response, next) => {
  try {
    const channel = request.body?.channel;
    if (!['email', 'push'].includes(channel)) return response.status(400).json({ error: 'Invalid notification channel.' });
    const key = `${request.user.id}:${channel}`;
    if (!(await claimNotificationTestCooldown(key))) return response.status(429).json({ error: 'Please wait one minute before another test.' });
    const stored = await getWorkspaceDatabase({ catalog: 'metadata' });
    const member = memberForProfile(bindAccessProfiles(stored, getAccessProfiles()), request.user);
    // Recipient is resolved from the authenticated profile, never accepted from the request body.
    if (!member || member.email?.toLowerCase() !== request.user.email?.toLowerCase()) throw permissionError('profile');
    response.json(await sendOwnTestNotification(stored, member, channel));
  } catch (error) {
    next(error);
  }
});

app.post('/api/push/subscriptions', async (request, response, next) => {
  try {
    const stored = await getWorkspaceDatabase({ catalog: 'metadata' });
    const member = memberForProfile(bindAccessProfiles(stored, getAccessProfiles()), request.user);
    if (!member) throw Object.assign(new Error('Your profile is not linked to a workspace member.'), { statusCode: 403, code: 'MEMBER_REQUIRED' });
    const result = await upsertPushSubscription(member.id, request.user.id, request.body?.subscription, {
      origin: request.get('origin'),
      locale: request.body?.locale,
      userAgent: request.get('user-agent'),
    });
    response.status(201).json({ subscription: result });
  } catch (error) {
    next(error);
  }
});

app.delete('/api/push/subscriptions', async (request, response, next) => {
  try {
    const stored = await getWorkspaceDatabase({ catalog: 'metadata' });
    const member = memberForProfile(bindAccessProfiles(stored, getAccessProfiles()), request.user);
    if (!member) throw Object.assign(new Error('Your profile is not linked to a workspace member.'), { statusCode: 403, code: 'MEMBER_REQUIRED' });
    response.json({ removed: await removePushSubscription(member.id, request.body?.endpoint) });
  } catch (error) {
    next(error);
  }
});

app.get('/api/storage/status', async (_request, response, next) => {
  try {
    response.json(await getWorkspaceStatus());
  } catch (error) {
    next(error);
  }
});

app.delete('/api/notifications/read', async (request, response, next) => {
  try {
    const revision = Number(request.body?.revision);
    if (!Number.isInteger(revision) || revision < 0) throw new TypeError('A valid workspace revision is required.');
    const stored = await getWorkspaceDatabase();
    const member = memberForProfile(bindAccessProfiles(stored, getAccessProfiles()), request.user);
    if (!member) throw Object.assign(new Error('Your profile is not linked to a workspace member.'), { statusCode: 403, code: 'MEMBER_REQUIRED' });
    let removed = 0;
    const data = await mutateWorkspaceDatabase(
      database => {
        database.notifs = (database.notifs || []).filter(notification => {
          const shouldRemove = notification.read && notificationRecipient(notification, database) === member.id;
          if (shouldRemove) removed += 1;
          return !shouldRemove;
        });
        return database;
      },
      revision,
      { role: 'admin' },
    );
    response.json({ data, removed });
  } catch (error) {
    next(error);
  }
});

app.get('/api/backups', requireRole('admin'), async (_request, response, next) => {
  try {
    response.json({ backups: await listWorkspaceBackups() });
  } catch (error) {
    next(error);
  }
});

app.get('/api/recovery/export', requireRole('admin'), async (_request, response, next) => {
  try {
    const data = await getWorkspaceDatabase();
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.setHeader('Content-Disposition', `attachment; filename="smena-recovery-${new Date().toISOString().slice(0, 10)}.json"`);
    await writeRecoveryBundle(data, getStorageProvider(), response);
  } catch (error) {
    next(error);
  }
});

app.post('/api/import/portable', requireRole('admin', 'editor'), async (request, response, next) => {
  try {
    response.json(
      await importPortableWorkspace(request.body?.payload, request.body?.revision, request.body?.conflictPolicy, {
        role: request.user.role,
        includeDefinitions: request.body?.includeDefinitions,
      }),
    );
  } catch (error) {
    next(error);
  }
});

app.post('/api/backups', requireRole('admin'), async (request, response, next) => {
  try {
    response.status(201).json({ backup: await createWorkspaceBackup(request.body?.label) });
  } catch (error) {
    next(error);
  }
});

app.post('/api/backups/:id/restore', requireRole('admin'), async (request, response, next) => {
  try {
    response.json({ data: await restoreWorkspaceBackup(request.params.id, request.body?.revision) });
  } catch (error) {
    next(error);
  }
});

app.delete('/api/trash/:id', requireRole('admin', 'editor'), async (request, response, next) => {
  try {
    const revision = Number(request.body?.revision);
    if (!Number.isInteger(revision) || revision < 0) throw new TypeError('A valid workspace revision is required.');
    let removed;
    const data = await mutateWorkspaceDatabase(
      database => {
        removed = (database.trash || []).find(item => item.id === request.params.id);
        if (!removed) throw Object.assign(new Error('Trash item not found.'), { statusCode: 404, code: 'TRASH_NOT_FOUND' });
        const memberId = memberForProfile(database, request.user)?.id || request.user.id;
        const project = trashProject(removed) || database.projects?.find(item => item.id === trashProjectId(removed));
        if (request.user.role !== 'admin' && (project ? !canEditProject(project, memberId, request.user.role) : removed.deletedBy !== memberId))
          throw permissionError('trash');
        if (request.user.role !== 'admin' && [removed.data?.file, ...(removed.data?.files || [])].some(file => file?.by && file.by !== memberId))
          throw permissionError('files');
        database.trash = database.trash.filter(item => item.id !== removed.id);
        for (const file of [removed.data?.file, ...(removed.data?.files || [])].filter(Boolean)) retainDetachedFile(database, file);
        return database;
      },
      revision,
      { role: request.user.role },
    );
    response.json({ data, cleanupPending: false, contentRetainedForBackups: true });
  } catch (error) {
    next(error);
  }
});

app.get('/api/workspace', async (request, response, next) => {
  try {
    const database = await getWorkspaceDatabase(request.get('x-smena-file-catalog') === 'demand' ? { catalog: 'metadata' } : {});
    const id = request.get('x-smena-open-file');
    let resolved;
    if (request.get('x-smena-file-catalog') === 'demand' && id && /^[\w-]{1,180}$/.test(id)) {
      try {
        const page = await getWorkspaceFileCatalogPage(request.user, { revision: database.revision, ids: [id] });
        resolved = { id, revision: page.revision, file: page.files[0] || null };
      } catch (error) {
        // If a move landed between the two reads, let normal catalog hydration
        // retry against a fresh revision.
        if (error.code !== 'REVISION_CONFLICT') throw error;
      }
    }
    response.json({ data: workspaceCoreData(bindAccessProfiles(database, getAccessProfiles())), resolved });
  } catch (error) {
    next(error);
  }
});

app.get('/api/whiteboards/search', async (request, response, next) => {
  const signal = requestSignal(request, response);
  try {
    const q = String(request.query.q || '').slice(0, 1000);
    const database = await getWorkspaceDatabase({ catalog: 'metadata', knowledge: false, knowledgeSignal: signal });
    const data = projectWorkspace(workspaceCoreData(bindAccessProfiles(database, getAccessProfiles())), request.user);
    data.me = memberForProfile(data, request.user)?.id || request.user.id;
    const totals = {},
      offsets = { whiteboards: Math.max(0, Number(request.query.offset) || 0) };
    signal.throwIfAborted();
    const results = searchWorkspace(data, q, { role: request.user.role, totals, offsets, limit: Number(request.query.limit) || 30 });
    response.setHeader('Cache-Control', 'no-store');
    response.json({
      whiteboards: results.whiteboards.map(b => {
        const copy = { ...b };
        delete copy.whiteboard;
        return copy;
      }),
      total: totals.whiteboards || 0,
      offset: offsets.whiteboards || 0,
      revision: database.revision,
    });
  } catch (error) {
    if (!signal.aborted) next(error);
  }
});

app.get('/api/whiteboards/:id/content', async (request, response, next) => {
  try {
    const database = await getWorkspaceDatabase({ catalog: 'metadata' });
    const board = whiteboardDocument(database, request.params.id);
    const actor = memberForProfile(bindAccessProfiles(database, getAccessProfiles()), request.user)?.id || request.user.id;
    if (!canReadWhiteboard(database, board, actor, request.user.role)) return response.status(404).json({ error: 'Whiteboard not found.' });
    if (!Number.isSafeInteger(Number(request.query.revision)) || Number(request.query.revision) !== database.revision)
      throw new RevisionConflictError(database.revision);
    response.setHeader('Cache-Control', 'no-store');
    response.json({ board: whiteboardOf(board), hash: whiteboardHash(whiteboardOf(board)), revision: database.revision });
  } catch (error) {
    next(error);
  }
});

app.get('/api/whiteboards/:id/versions', async (request, response, next) => {
  try {
    const database = await getWorkspaceDatabase({ catalog: 'metadata' });
    const board = whiteboardDocument(database, request.params.id);
    const actor = memberForProfile(bindAccessProfiles(database, getAccessProfiles()), request.user)?.id || request.user.id;
    if (!canReadWhiteboard(database, board, actor, request.user.role)) return response.status(404).json({ error: 'Whiteboard not found.' });
    response.setHeader('Cache-Control', 'no-store');
    response.json({ board: whiteboardOf(board), baseHash: whiteboardHash(whiteboardOf(board)), versions: whiteboardVersions(database, board.id) });
  } catch (error) {
    next(error);
  }
});

app.get('/api/projects/:id/whiteboard-versions', async (request, response, next) => {
  try {
    const database = await getWorkspaceDatabase({ catalog: 'metadata' }),
      project = database.projects.find(p => p.id === request.params.id);
    const actor = memberForProfile(bindAccessProfiles(database, getAccessProfiles()), request.user)?.id || request.user.id;
    if (!project || !canReadProject(project, actor, request.user.role)) return response.status(404).json({ error: 'Project not found.' });
    response.setHeader('Cache-Control', 'no-store');
    response.json({
      board: whiteboardOf(project),
      baseHash: whiteboardHash(whiteboardOf(project)),
      versions: whiteboardVersions(database, legacyWhiteboard(database, project.id)?.id || project.id),
    });
  } catch (error) {
    next(error);
  }
});

app.get('/api/workspace/revision', async (request, response, next) => {
  try {
    const database = request.workspaceSnapshot || (await getWorkspaceDatabase());
    const documents = Object.fromEntries(
      DOCUMENT_NAMES.map(name => {
        const metadata = database._documentRevisions?.[name];
        return [name, { revision: Number(metadata?.revision || 0), updatedAt: metadata?.updatedAt || database.updatedAt }];
      }),
    );
    const etag = workspaceRevisionEtag(database.revision, database.updatedAt);
    response.setHeader('ETag', etag);
    if (request.get('if-none-match') === etag) return response.status(304).end();
    response.json({ revision: database.revision, updatedAt: database.updatedAt, documents, user: request.user });
  } catch (error) {
    next(error);
  }
});

app.put('/api/workspace', requireRole('admin', 'editor'), async (request, response, next) => {
  try {
    const rawIncoming = workspaceCoreData(request.body?.data);
    const demandBoards = request.get('x-smena-whiteboards') === 'demand';
    const incoming = rawIncoming;
    const actorMemberId = memberForProfile(bindAccessProfiles(request.workspaceSnapshot, getAccessProfiles()), request.user)?.id || request.user.id;
    if (request.get('x-smena-file-catalog') === 'demand' && (request.body?.fileChanges?.upsert?.length || request.body?.fileChanges?.remove?.length)) {
      const fileIncoming = demandBoards ? restoreWhiteboardBodies(await getWorkspaceDatabase({ catalog: 'metadata' }), rawIncoming) : incoming;
      const patched =
        (await tryMutateWorkspaceFileRemoval(fileIncoming, request.body.fileChanges, request.body?.revision, request.user, getAccessProfiles())) ||
        (await tryMutateWorkspaceFiles(fileIncoming, request.body.fileChanges, request.body?.revision, request.user, getAccessProfiles()));
      if (patched) return response.json({ data: workspaceCoreData(patched) });
    }
    let knownNotifications;
    const data = await mutateWorkspaceDatabase(
      stored => {
        let nextData = demandBoards ? restoreWhiteboardBodies(stored, rawIncoming) : incoming;
        if (request.body?.fileChanges) {
          if (Object.hasOwn(nextData, 'files')) throw new TypeError('Do not mix a complete catalog and file changes.');
          // Reconstruct and authorize against the same canonical snapshot that
          // will be written, not a second full read before the write boundary.
          const visible = projectWorkspace(stored, request.user);
          nextData = { ...nextData, files: completeCatalogCascade(visible, nextData, applyFileCatalogChanges(visible.files || [], request.body.fileChanges)) };
        }
        knownNotifications = new Set((stored.notifs || []).map(notification => notification.id));
        if (request.user.role === 'editor') nextData = restoreUnauthorizedChanges(stored, nextData, request.user.role, actorMemberId).data;
        return mergeClientWorkspace(stored, nextData, request.user.role, actorMemberId);
      },
      request.body?.revision,
      { role: request.user.role, actorMemberId },
    );
    const createdNotifications = (data.notifs || []).filter(notification => !knownNotifications.has(notification.id));
    // The events were persisted with the task. A provider outage must not turn
    // a successful task write into an HTTP failure or lose delivery work.
    if (createdNotifications.length) {
      await deliverWorkspaceNotifications(data, createdNotifications, { source: 'workspace' }).catch(error =>
        console.error('[Outbox] Deferred retry:', error.code || error.name),
      );
    }
    response.json({ data: workspaceCoreData(data) });
  } catch (error) {
    next(error);
  }
});

app.get('/api/knowledge/:id/versions', async (request, response, next) => {
  try {
    const offset = request.query.offset || '0';
    if (typeof offset !== 'string' || !/^\d{1,7}$/.test(offset)) throw new TypeError('Invalid version offset.');
    const database = await getWorkspaceDatabase({ fields: ['knowledgeNotes', 'members'] });
    knowledgeActor(database, request.user, getAccessProfiles());
    response.json(knowledgeVersionPage(database, request.params.id, Number(offset)));
  } catch (error) {
    next(error);
  }
});
app.get('/api/knowledge/:id/versions/:version', async (request, response, next) => {
  try {
    const database = await getWorkspaceDatabase({ fields: ['knowledgeNotes', 'members'] });
    knowledgeActor(database, request.user, getAccessProfiles());
    response.json(await getKnowledgeVersion(database, getStorageProvider(), request.params.id, request.params.version));
  } catch (error) {
    next(error);
  }
});
app.get('/api/knowledge/notes/:id', async (request, response, next) => {
  try {
    response.json(await readKnowledgeNote(request.params.id, request.user, getAccessProfiles()));
  } catch (error) {
    next(error);
  }
});
app.get('/api/knowledge/notes/:id/review', async (request, response, next) => {
  try {
    response.json(await readKnowledgeGovernance(request.params.id, request.user, getAccessProfiles()));
  } catch (error) {
    next(error);
  }
});
app.get('/api/knowledge/intake', async (request, response, next) => {
  try {
    response.json(await readKnowledgeIntakeQueue(request.query, request.user, getAccessProfiles()));
  } catch (error) {
    next(error);
  }
});
app.get('/api/projects/:id/workflow', async (request, response, next) => {
  try {
    response.json(await readProjectWorkflow(request.params.id, request.user, getAccessProfiles()));
  } catch (error) {
    next(error);
  }
});
app.get('/api/projects/:id/automations', async (request, response, next) => {
  try {
    response.json(await readProjectAutomations(request.params.id, request.user, getAccessProfiles()));
  } catch (error) {
    next(error);
  }
});
app.post('/api/projects/:id/automations', requireRole('admin', 'editor'), async (request, response, next) => {
  try {
    response.json(await writeProjectAutomations(request.params.id, request.body, request.user, getAccessProfiles()));
  } catch (error) {
    next(error);
  }
});
app.post('/api/projects/:id/automations/preview', requireRole('admin', 'editor'), async (request, response, next) => {
  try {
    response.json(await previewProjectAutomations(request.params.id, request.body, request.user, getAccessProfiles()));
  } catch (error) {
    next(error);
  }
});
app.post('/api/projects/:id/workflow', requireRole('admin', 'editor'), async (request, response, next) => {
  try {
    response.json(await writeProjectWorkflow(request.params.id, request.body, request.user, getAccessProfiles()));
  } catch (error) {
    next(error);
  }
});
app.get('/api/knowledge/notes/:id/intake', async (request, response, next) => {
  try {
    response.json(await readKnowledgeIntake(request.params.id, request.user, getAccessProfiles()));
  } catch (error) {
    next(error);
  }
});
app.post('/api/knowledge/notes/:id/intake', requireRole('admin', 'editor'), async (request, response, next) => {
  try {
    response.json(await writeKnowledgeIntake(request.params.id, request.body, request.user, getAccessProfiles()));
  } catch (error) {
    next(error);
  }
});
app.post('/api/knowledge/notes/:id/review', requireRole('admin', 'editor'), async (request, response, next) => {
  try {
    response.json(await writeKnowledgeGovernance(request.params.id, request.body, request.user, getAccessProfiles()));
  } catch (error) {
    next(error);
  }
});
app.get('/api/knowledge/catalog', async (request, response, next) => {
  try {
    response.json({
      data: await (request.query.page === '1'
        ? readKnowledgeCatalogPage(request.query, request.user, getAccessProfiles())
        : readKnowledgeCatalog(request.user, getAccessProfiles())),
    });
  } catch (error) {
    next(error);
  }
});
app.patch('/api/knowledge/catalog', requireRole('admin', 'editor'), async (request, response, next) => {
  try {
    response.json({ data: await applyKnowledgeCatalogDelta(request.body?.delta, request.body?.revision, request.user, getAccessProfiles()) });
  } catch (error) {
    next(error);
  }
});
app.put('/api/knowledge/catalog', requireRole('admin', 'editor'), async (request, response, next) => {
  try {
    response.json({ data: await replaceKnowledgeCatalog(request.body?.data, request.body?.revision, request.user, getAccessProfiles()) });
  } catch (error) {
    next(error);
  }
});
app.post('/api/knowledge/trash', requireRole('admin', 'editor'), async (request, response, next) => {
  try {
    response.json(await updateKnowledgeTrash('trash', request.body?.ids, request.body?.revision, request.user, getAccessProfiles()));
  } catch (error) {
    next(error);
  }
});
app.post('/api/knowledge/trash/:id/restore', requireRole('admin', 'editor'), async (request, response, next) => {
  try {
    response.json(await updateKnowledgeTrash('restore', request.params.id, request.body?.revision, request.user, getAccessProfiles()));
  } catch (error) {
    next(error);
  }
});
app.get('/api/knowledge/migration', requireRole('admin'), async (request, response, next) => {
  try {
    response.json(await readKnowledgeMigration(request.user, getAccessProfiles()));
  } catch (error) {
    next(error);
  }
});
app.post('/api/knowledge/migration', requireRole('admin'), async (request, response, next) => {
  try {
    response.json(await startKnowledgeMigration(request.body?.reviewKey, request.user, getAccessProfiles()));
  } catch (error) {
    next(error);
  }
});
app.post('/api/knowledge/migration/:id', requireRole('admin'), async (request, response, next) => {
  try {
    response.json(await stepKnowledgeMigration(request.params.id, request.user, getAccessProfiles(), { pause: request.body?.pause === true }));
  } catch (error) {
    next(error);
  }
});
app.patch('/api/knowledge/notes/:id', requireRole('admin', 'editor'), async (request, response, next) => {
  try {
    response.json(await patchKnowledgeNote(request.params.id, request.body?.patch, request.body?.noteHash, request.user, getAccessProfiles()));
  } catch (error) {
    next(error);
  }
});
app.get('/api/knowledge/search/status', requireRole('admin'), async (request, response, next) => {
  const signal = requestSignal(request, response);
  try {
    response.json(await readKnowledgeSearchStatus(request.user, getAccessProfiles(), { verify: request.query.verify === '1', signal }));
  } catch (error) {
    if (!signal.aborted) next(error);
  }
});
app.post('/api/knowledge/search/rebuild', requireRole('admin'), async (request, response, next) => {
  try {
    response.json(await rebuildKnowledgeSearch(request.user, getAccessProfiles()));
  } catch (error) {
    next(error);
  }
});
app.get('/api/knowledge/search', async (request, response, next) => {
  const signal = requestSignal(request, response);
  try {
    const { q = '', folder = 'all', tag = '', sort = 'updated', offset = '0', mode = 'knowledge', recent = '[]' } = request.query;
    if (
      [q, folder, tag, sort, offset, mode, recent].some(value => typeof value !== 'string') ||
      !['knowledge', 'workspace'].includes(mode) ||
      q.length > 1000 ||
      recent.length > 20000 ||
      tag.length > 180 ||
      folder.length > 180 ||
      !/^\d{1,7}$/.test(offset)
    )
      return response.status(400).json({ error: 'Invalid search parameters.', code: 'INVALID_SEARCH' });
    let recentIds;
    try {
      recentIds = JSON.parse(recent);
    } catch {
      recentIds = null;
    }
    if (!Array.isArray(recentIds) || recentIds.length > 100 || recentIds.some(id => typeof id !== 'string' || id.length > 180))
      return response.status(400).json({ error: 'Invalid search parameters.', code: 'INVALID_SEARCH' });
    const database = await getWorkspaceDatabase({
      knowledgeSignal: signal,
      knowledgeAuthorize: root => knowledgeActor(root, request.user, getAccessProfiles()),
      fields: ['members', '_userPrefs', 'knowledgeNotes', 'knowledgeFolders', 'createdAt', 'revision', '_documentRevisions', '_knowledgeSearch'],
    });
    response.json(
      await searchKnowledge(database, request.user, getAccessProfiles(), {
        signal,
        query: q,
        mode,
        recent: recentIds,
        folder,
        tag,
        sort: sort === 'title' ? 'title' : 'updated',
        offset: Number(offset),
      }),
    );
  } catch (error) {
    if (!signal.aborted) next(error);
  }
});

app.get('/api/knowledge/imports', requireRole('admin', 'editor'), async (request, response, next) => {
  try {
    response.json({ jobs: await readKnowledgeImports(request.user, getAccessProfiles()) });
  } catch (error) {
    next(error);
  }
});
app.post('/api/knowledge/imports', requireRole('admin', 'editor'), async (request, response, next) => {
  try {
    response.json({ job: await startKnowledgeImport(request.body, request.user, getAccessProfiles()) });
  } catch (error) {
    next(error);
  }
});
app.post('/api/knowledge/imports/:id', requireRole('admin', 'editor'), async (request, response, next) => {
  try {
    response.json({ job: await controlKnowledgeImport(request.params.id, request.body?.state, request.user, getAccessProfiles()) });
  } catch (error) {
    next(error);
  }
});
app.post('/api/knowledge/imports/:id/prepare', requireRole('admin', 'editor'), async (request, response, next) => {
  try {
    response.json({ job: await prepareKnowledgeImport(request.params.id, request.user, getAccessProfiles()) });
  } catch (error) {
    next(error);
  }
});
app.post('/api/knowledge/imports/:id/entries', requireRole('admin', 'editor'), async (request, response, next) => {
  try {
    response.json({ job: await appendKnowledgeImport(request.params.id, request.body?.key, request.body?.source, request.user, getAccessProfiles()) });
  } catch (error) {
    next(error);
  }
});

app.get('/api/workspace-documents/:name', async (request, response, next) => {
  try {
    if (!DOCUMENT_NAMES.includes(request.params.name)) return response.status(404).json({ error: 'Workspace document not found.', code: 'DOCUMENT_NOT_FOUND' });
    const legacy = await getWorkspaceDatabase({
      fields: ['_aggregateVersion', '_documentRevisions', 'createdAt', 'updatedAt', ...WORKSPACE_DOCUMENTS[request.params.name]],
    });
    response.json({ data: await getWorkspaceDocument(request.params.name, legacy, { cacheBodies: true }) });
  } catch (error) {
    next(error);
  }
});

app.put('/api/workspace-documents/:name', requireRole('admin', 'editor'), async (request, response, next) => {
  try {
    if (!DOCUMENT_NAMES.includes(request.params.name)) return response.status(404).json({ error: 'Workspace document not found.', code: 'DOCUMENT_NOT_FOUND' });
    const data = await replaceWorkspaceDocument(request.params.name, validateDocumentInput(request.params.name, request.body?.data), request.body?.revision, {
      profile: request.user,
      profiles: getAccessProfiles(),
    });
    response.json({ data });
  } catch (error) {
    next(error);
  }
});

app.delete('/api/workspace', requireRole('admin'), async (request, response, next) => {
  try {
    const data = await mutateWorkspaceDatabase(current => clearWorkspaceContent(current), request.body?.revision, {
      role: request.user.role,
      replaceDocuments: true,
      backupLabel: 'Before clearing workspace content',
    });
    response.json({ data: workspaceCoreData(data) });
  } catch (error) {
    next(error);
  }
});

app.use('/api', (_request, response) => {
  response.status(404).json({ error: 'API route not found.' });
});

app.use((error, request, response, next) => {
  void next;
  console.error('[API]', { requestId: request.requestId, durationMs: Date.now() - request.startedAt, ...safeProviderError(error) });
  if (response.headersSent) return response.destroy();
  const status = error.statusCode || (error instanceof TypeError ? 400 : 503);
  const body = {
    requestId: request.requestId,
    error: status === 503 ? 'Workspace storage is unavailable.' : error.message,
    code: error.code || (status === 400 ? 'INVALID_REQUEST' : status === 413 ? 'PAYLOAD_TOO_LARGE' : 'STORAGE_UNAVAILABLE'),
  };
  if (error instanceof RevisionConflictError || Number.isSafeInteger(error.currentRevision)) body.currentRevision = error.currentRevision;
  if (Number.isSafeInteger(error.maxBytes)) body.maxBytes = error.maxBytes;
  if (Number.isSafeInteger(error.actualBytes)) body.actualBytes = error.actualBytes;
  if (Array.isArray(error.fields)) body.fields = error.fields;
  if (error.code === 'PUBLIC_DESTINATION') body.exposure = error.exposure;
  response.status(status).json(body);
});
