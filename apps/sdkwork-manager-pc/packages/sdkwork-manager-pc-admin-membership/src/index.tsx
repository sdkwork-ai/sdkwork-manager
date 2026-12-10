import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Link, useLocation } from "react-router-dom";
import type {
  AdminMembershipEntitlementItem,
  AdminMembershipMemberItem,
  AdminMembershipPackageGroupItem,
  AdminMembershipPackageGroupMutation,
  AdminMembershipPackageItem,
  AdminMembershipPackageMutation,
  AdminMembershipPlanItem,
  AdminMembershipPlanMutation,
  AdminMembershipProgramItem,
  AdminMembershipProgramMutation,
  MembershipAudience,
  MembershipBackendListQuery,
  MembershipBackendPage,
  MembershipProgramAudience,
  SdkworkMembershipBackendService,
} from "@sdkwork/membership-service";
import { getManagerMembershipBackendService } from "@sdkwork/manager-pc-admin-core";
import {
  hasManagerPermission,
  type AdminModuleContribution,
} from "@sdkwork/manager-pc-core";
import {
  ConfirmDialog,
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@sdkwork/ui-pc-react";

import { resolveMembershipMessages } from "./i18n";

type Messages = ReturnType<typeof resolveMembershipMessages>;
type FieldOption = { value: string; label: string };
type FieldDefinition = {
  key: string;
  label: string;
  type?: "number" | "select" | "text";
  options?: ReadonlyArray<FieldOption>;
  hint?: string;
  defaultValue?: string;
};
/** Per-record presentation and payload rules for a catalog table (audience-dependent units, hidden required fields). */
type CatalogFieldAdapter<T> = {
  fieldsFor?: (record: T | undefined) => FieldDefinition[];
  toDraft?: (record: T) => Record<string, string>;
  toInput?: (
    draft: Record<string, string>,
    record: T | undefined,
  ) => Record<string, string>;
  formatCell?: (record: T, field: FieldDefinition) => string;
};
type CatalogFilter = {
  label: string;
  options: ReadonlyArray<FieldOption>;
  value: string;
  onChange: (value: string) => void;
};
type CatalogRecord = { id: string; status: string };

function useMembershipPage<T>(
  loader: (
    query: MembershipBackendListQuery,
  ) => Promise<MembershipBackendPage<T>>,
) {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [result, setResult] = useState<MembershipBackendPage<T>>({
    items: [],
    pageInfo: { mode: "offset", page: 1, pageSize: 20 },
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const reload = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      setResult(
        await loader({ page, pageSize: 20, status: status || undefined }),
      );
      return true;
    } catch {
      setError(true);
      return false;
    } finally {
      setLoading(false);
    }
  }, [loader, page, status]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { error, loading, page, reload, result, setPage, setStatus, status };
}

function PageState({
  children,
  error,
  loading,
  messages,
}: {
  children: ReactNode;
  error: boolean;
  loading: boolean;
  messages: Messages;
}) {
  return (
    <>
      {error ? (
        <p className="manager-feedback manager-feedback--error" role="alert">
          {messages.error}
        </p>
      ) : null}
      {loading ? (
        <p className="manager-feedback" role="status">
          {messages.loading}
        </p>
      ) : (
        children
      )}
    </>
  );
}

function Pagination({
  page,
  pageInfo,
  setPage,
  messages,
}: {
  page: number;
  pageInfo: MembershipBackendPage<unknown>["pageInfo"];
  setPage: (value: number | ((current: number) => number)) => void;
  messages: Messages;
}) {
  const totalPages =
    pageInfo.totalPages ?? (pageInfo.hasMore ? page + 1 : page);
  return (
    <div className="manager-operations-pagination">
      <button
        disabled={page <= 1}
        onClick={() => setPage((value) => value - 1)}
        type="button"
      >
        {messages.previous}
      </button>
      <span>
        {page} / {Math.max(1, totalPages)}
      </span>
      <button
        disabled={page >= Math.max(1, totalPages)}
        onClick={() => setPage((value) => value + 1)}
        type="button"
      >
        {messages.next}
      </button>
    </div>
  );
}

function EmptyRow({
  columns,
  messages,
}: {
  columns: number;
  messages: Messages;
}) {
  return (
    <tr>
      <td colSpan={columns}>{messages.empty}</td>
    </tr>
  );
}

function MembershipOverview({
  messages,
  service,
}: {
  messages: Messages;
  service: SdkworkMembershipBackendService;
}) {
  const [metrics, setMetrics] = useState<Array<[string, number]> | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    void Promise.all([
      service.listMembers({ page: 1, pageSize: 20 }),
      service.listPlans({ page: 1, pageSize: 20 }),
      service.listPackages({ page: 1, pageSize: 20 }),
      service.listEntitlements({ page: 1, pageSize: 20 }),
    ])
      .then(([members, plans, packages, entitlements]) =>
        setMetrics([
          [messages.routes.members[0], members.items.length],
          [messages.routes.plans[0], plans.items.length],
          [messages.routes.packages[0], packages.items.length],
          [messages.routes.entitlements[0], entitlements.items.length],
        ]),
      )
      .catch(() => setError(true));
  }, [messages, service]);
  return (
    <section className="manager-operations-page">
      <p className="manager-operations-note">{messages.currentPage}</p>
      <PageState error={error} loading={!metrics && !error} messages={messages}>
        <div className="manager-kpi-grid">
          {metrics?.map(([label, value]) => (
            <article key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
            </article>
          ))}
        </div>
      </PageState>
    </section>
  );
}

function MembersPage({
  messages,
  service,
}: {
  messages: Messages;
  service: SdkworkMembershipBackendService;
}) {
  const [page, setPage] = useState(1);
  const [userId, setUserId] = useState("");
  const [status, setStatus] = useState("");
  const [submittedUserId, setSubmittedUserId] = useState("");
  const [submittedStatus, setSubmittedStatus] = useState("");
  const [result, setResult] = useState<
    MembershipBackendPage<AdminMembershipMemberItem>
  >({ items: [], pageInfo: { mode: "offset", pageSize: 20 } });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      setResult(
        await service.listMembers({
          page,
          pageSize: 20,
          status: submittedStatus || undefined,
          userId: submittedUserId || undefined,
        }),
      );
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [page, service, submittedStatus, submittedUserId]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSubmittedStatus(status.trim());
      setSubmittedUserId(userId.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [status, userId]);
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <section className="manager-operations-page">
      <div className="manager-operations-filter-row">
        <label>
          {messages.search}
          <input
            aria-label="userId"
            onChange={(event) => {
              setPage(1);
              setUserId(event.target.value);
            }}
            placeholder="User ID"
            value={userId}
          />
        </label>
        <label>
          {messages.status}
          <select
            aria-label="status"
            onChange={(event) => {
              setPage(1);
              setStatus(event.target.value);
            }}
            value={status}
          >
            <option value="">--</option>
            {["active", "inactive", "expired", "suspended", "cancelled"].map(
              (value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ),
            )}
          </select>
        </label>
      </div>
      <PageState error={error} loading={loading} messages={messages}>
        <div aria-label={messages.routes.members[0]} className="manager-operations-table-wrap" role="region" tabIndex={0}>
          <table className="manager-operations-table">
            <caption className="sr-only">{messages.routes.members[0]}</caption>
            <thead>
              <tr>
                <th>ID</th>
                <th>User</th>
                <th>Plan</th>
                <th>Status</th>
                <th>Period</th>
                <th>{messages.details}</th>
              </tr>
            </thead>
            <tbody>
              {result.items.length ? (
                result.items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <code>{item.id}</code>
                    </td>
                    <td>{item.ownerUserId}</td>
                    <td>
                      <strong>{item.planCode}</strong>
                    </td>
                    <td>
                      <span
                        className="manager-status-badge"
                        data-status={item.status}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td>
                      {item.startedAt}
                      <small>{item.expiresAt}</small>
                    </td>
                    <td className="manager-operations-actions">
                      <Link
                        to={`/admin/memberships/members/${encodeURIComponent(item.id)}`}
                      >
                        {messages.details}
                      </Link>
                    </td>
                  </tr>
                ))
              ) : (
                <EmptyRow columns={6} messages={messages} />
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          messages={messages}
          page={page}
          pageInfo={result.pageInfo}
          setPage={setPage}
        />
      </PageState>
    </section>
  );
}

function MemberDetailPage({
  messages,
  service,
}: {
  messages: Messages;
  service: SdkworkMembershipBackendService;
}) {
  const { pathname } = useLocation();
  const membershipId = decodeURIComponent(
    pathname.split("/").filter(Boolean).at(-1) ?? "",
  );
  const canManage = hasManagerPermission("commerce.memberships.manage");
  const [member, setMember] = useState<AdminMembershipMemberItem | null>(null);
  const [entitlements, setEntitlements] = useState<
    AdminMembershipEntitlementItem[]
  >([]);
  const [status, setStatus] = useState("");
  const [statusEditorOpen, setStatusEditorOpen] = useState(false);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "error" | "success";
    message: string;
  } | null>(null);
  const load = useCallback(async () => {
    setError(false);
    try {
      const [item, page] = await Promise.all([
        service.getMember(membershipId),
        service.listEntitlements({ membershipId, page: 1, pageSize: 20 }),
      ]);
      setMember(item);
      setStatus(item.status);
      setEntitlements(page.items);
      return true;
    } catch {
      setError(true);
      return false;
    }
  }, [membershipId, service]);
  useEffect(() => {
    void load();
  }, [load]);
  const updateStatus = async () => {
    if (status === member?.status) return;
    setSaving(true);
    setFeedback(null);
    try {
      await service.updateMemberStatus(membershipId, { status });
      if (!(await load())) throw new Error("membership refresh failed");
      setStatusEditorOpen(false);
      setFeedback({ kind: "success", message: messages.mutationSuccess });
    } catch {
      setFeedback({ kind: "error", message: messages.mutationError });
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className="manager-operations-page">
      <div className="manager-operations-toolbar">
        <Link to="/admin/memberships/members">
          ← {messages.routes.members[0]}
        </Link>
      </div>
      {feedback ? (
        <p
          className={`manager-feedback manager-feedback--${feedback.kind}`}
          role={feedback.kind === "error" ? "alert" : "status"}
        >
          {feedback.message}
        </p>
      ) : null}
      <PageState error={error} loading={!member && !error} messages={messages}>
        {member ? (
          <div className="manager-detail-grid">
            <article>
              <h2>{member.id}</h2>
              <dl>
                <div>
                  <dt>User</dt>
                  <dd>{member.ownerUserId}</dd>
                </div>
                <div>
                  <dt>Plan</dt>
                  <dd>{member.planCode}</dd>
                </div>
                <div>
                  <dt>Status</dt>
                  <dd>
                    <span
                      className="manager-status-badge"
                      data-status={member.status}
                    >
                      {member.status}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>Period</dt>
                  <dd>
                    {member.startedAt} – {member.expiresAt}
                  </dd>
                </div>
              </dl>
              {canManage ? (
                <div className="manager-operations-actions">
                  <button
                    disabled={saving}
                    onClick={() => {
                      setStatus(member.status);
                      setStatusEditorOpen(true);
                    }}
                    type="button"
                  >
                    {messages.edit}
                  </button>
                </div>
              ) : null}
            </article>
          </div>
        ) : null}
        <h3 className="manager-detail-section-title">
          {messages.routes.entitlements[0]}
        </h3>
        <div aria-label={messages.routes.entitlements[0]} className="manager-operations-table-wrap" role="region" tabIndex={0}>
          <table className="manager-operations-table">
            <caption className="sr-only">{messages.routes.entitlements[0]}</caption>
            <thead>
              <tr>
                <th>Code</th>
                <th>Quota</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {entitlements.length ? (
                entitlements.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.code}</strong>
                    </td>
                    <td className="manager-numeric-cell">{item.quota}</td>
                    <td>
                      <span
                        className="manager-status-badge"
                        data-status={item.status}
                      >
                        {item.status}
                      </span>
                    </td>
                  </tr>
                ))
              ) : (
                <EmptyRow columns={3} messages={messages} />
              )}
            </tbody>
          </table>
        </div>
      </PageState>
      <Drawer
        open={statusEditorOpen}
        onOpenChange={(open) => {
          setStatusEditorOpen(open);
          if (!open && member) setStatus(member.status);
        }}
      >
        <DrawerContent size="sm">
          <DrawerHeader>
            <DrawerTitle>{messages.edit}</DrawerTitle>
            <DrawerDescription>{messages.confirmStatus}</DrawerDescription>
          </DrawerHeader>
          <DrawerBody>
            <label className="manager-drawer-field">
              {messages.status}
              <select
                disabled={saving}
                onChange={(event) => setStatus(event.target.value)}
                value={status}
              >
                {[
                  "active",
                  "inactive",
                  "expired",
                  "suspended",
                  "cancelled",
                ].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
          </DrawerBody>
          <DrawerFooter>
            <button
              disabled={saving}
              onClick={() => setStatusEditorOpen(false)}
              type="button"
            >
              {messages.cancel}
            </button>
            <button
              disabled={saving || status === member?.status}
              onClick={() => void updateStatus()}
              type="button"
            >
              {saving ? messages.processing : messages.save}
            </button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    </section>
  );
}

function CatalogCrudPage<T extends CatalogRecord>({
  description,
  fields,
  list,
  create,
  update,
  messages,
  tableLabel,
  adapter,
  filter,
}: {
  description: string;
  fields: FieldDefinition[];
  list: (
    query: MembershipBackendListQuery,
  ) => Promise<MembershipBackendPage<T>>;
  create: (input: Record<string, string>) => Promise<unknown>;
  update: (id: string, input: Record<string, string>) => Promise<unknown>;
  messages: Messages;
  tableLabel: string;
  adapter?: CatalogFieldAdapter<T>;
  filter?: CatalogFilter;
}) {
  const loader = useCallback(
    (query: MembershipBackendListQuery) => list(query),
    [list],
  );
  const state = useMembershipPage(loader);
  const canManage = hasManagerPermission("commerce.memberships.manage");
  const resolveFields = useCallback(
    (record?: T) => adapter?.fieldsFor?.(record) ?? fields,
    [adapter, fields],
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingRecord, setEditingRecord] = useState<T | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [disableTarget, setDisableTarget] = useState<T | null>(null);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "error" | "success";
    message: string;
  } | null>(null);
  const begin = (item?: T) => {
    setEditingId(item?.id ?? "");
    setEditingRecord(item ?? null);
    if (item && adapter?.toDraft) {
      setDraft(adapter.toDraft(item));
      return;
    }
    const record = item as unknown as Record<string, unknown> | undefined;
    setDraft(
      Object.fromEntries(
        resolveFields(item).map((field) => {
          const value = record?.[field.key];
          return [
            field.key,
            value === undefined || value === null
              ? field.defaultValue ?? ""
              : String(value),
          ];
        }),
      ),
    );
  };
  const closeEditor = () => {
    setEditingId(null);
    setEditingRecord(null);
    setDraft({});
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const baseInput = Object.fromEntries(
      resolveFields(editingRecord ?? undefined).map((field) => [
        field.key,
        draft[field.key] ?? "",
      ]),
    );
    const input = adapter?.toInput
      ? adapter.toInput(baseInput, editingRecord ?? undefined)
      : baseInput;
    setPending(true);
    setFeedback(null);
    try {
      if (editingId) await update(editingId, input);
      else await create(input);
      if (!(await state.reload()))
        throw new Error("membership catalog refresh failed");
      closeEditor();
      setFeedback({ kind: "success", message: messages.mutationSuccess });
    } catch {
      setFeedback({ kind: "error", message: messages.mutationError });
    } finally {
      setPending(false);
    }
  };
  const disable = async () => {
    if (!disableTarget) return;
    setPending(true);
    setFeedback(null);
    try {
      const target = disableTarget;
      const record = target as unknown as Record<string, unknown>;
      const recordDraft =
        adapter?.toDraft?.(target)
        ?? Object.fromEntries(
          resolveFields(target).map((field) => [
            field.key,
            String(record[field.key] ?? ""),
          ]),
        );
      const baseInput = Object.fromEntries(
        resolveFields(target).map((field) => [
          field.key,
          field.key === "status" ? "disabled" : recordDraft[field.key] ?? "",
        ]),
      );
      const input = adapter?.toInput
        ? adapter.toInput(baseInput, target)
        : baseInput;
      await update(target.id, input);
      if (!(await state.reload()))
        throw new Error("membership catalog refresh failed");
      setDisableTarget(null);
      setFeedback({ kind: "success", message: messages.mutationSuccess });
    } catch {
      setFeedback({ kind: "error", message: messages.mutationError });
    } finally {
      setPending(false);
    }
  };
  return (
    <section className="manager-operations-page">
      {feedback ? (
        <p
          className={`manager-feedback manager-feedback--${feedback.kind}`}
          role={feedback.kind === "error" ? "alert" : "status"}
        >
          {feedback.message}
        </p>
      ) : null}
      <div className="manager-operations-filter-row">
        {filter ? (
          <label>
            {filter.label}
            <select
              disabled={pending}
              onChange={(event) => {
                filter.onChange(event.target.value);
                state.setPage(1);
              }}
              value={filter.value}
            >
              {filter.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label>
          {messages.status}
          <input
            disabled={pending}
            onChange={(event) => {
              state.setPage(1);
              state.setStatus(event.target.value);
            }}
            placeholder="active"
            value={state.status}
          />
        </label>
        {canManage ? (
          <button disabled={pending} onClick={() => begin()} type="button">
            {messages.create}
          </button>
        ) : null}
      </div>
      <PageState
        error={state.error}
        loading={state.loading}
        messages={messages}
      >
        <div aria-label={tableLabel} className="manager-operations-table-wrap" role="region" tabIndex={0}>
          <table className="manager-operations-table">
            <caption className="sr-only">{tableLabel}</caption>
            <thead>
              <tr>
                {resolveFields(undefined).slice(0, 4).map((field) => (
                  <th key={field.key}>{field.label}</th>
                ))}
                {canManage ? <th>Actions</th> : null}
              </tr>
            </thead>
            <tbody>
              {state.result.items.length ? (
                state.result.items.map((item) => {
                  const record = item as unknown as Record<string, unknown>;
                  const recordFields = resolveFields(item);
                  return (
                    <tr key={item.id}>
                      {recordFields.slice(0, 4).map((field) => (
                        <td key={field.key}>
                          {field.key === "status" ? (
                            <span
                              className="manager-status-badge"
                              data-status={String(
                                record[field.key] ?? "unknown",
                              )}
                            >
                              {String(record[field.key] ?? "-")}
                            </span>
                          ) : adapter?.formatCell ? (
                            adapter.formatCell(item, field)
                          ) : (
                            String(record[field.key] ?? "-")
                          )}
                        </td>
                      ))}
                      {canManage ? (
                        <td className="manager-operations-actions">
                          <button
                            disabled={pending}
                            onClick={() => begin(item)}
                            type="button"
                          >
                            {messages.edit}
                          </button>
                          <button
                            className="manager-action-danger"
                            disabled={pending || item.status === "disabled"}
                            onClick={() => setDisableTarget(item)}
                            type="button"
                          >
                            {messages.remove}
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  );
                })
              ) : (
                <EmptyRow columns={canManage ? 5 : 4} messages={messages} />
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          messages={messages}
          page={state.page}
          pageInfo={state.result.pageInfo}
          setPage={state.setPage}
        />
      </PageState>
      <Drawer
        open={canManage && editingId !== null}
        onOpenChange={(open) => {
          if (!open && !pending) {
            closeEditor();
          }
        }}
      >
        <DrawerContent size="md">
          <form
            className="manager-drawer-form"
            onSubmit={(event) => void submit(event)}
          >
            <DrawerHeader>
              <DrawerTitle>
                {editingId ? messages.edit : messages.create}
              </DrawerTitle>
              <DrawerDescription>{description}</DrawerDescription>
            </DrawerHeader>
            <DrawerBody className="manager-drawer-fields">
              {resolveFields(editingRecord ?? undefined).map((field) => (
                <label className="manager-drawer-field" key={field.key}>
                  {field.label}
                  {field.type === "select" ? (
                    <select
                      disabled={pending}
                      onChange={(event) =>
                        setDraft((value) => ({
                          ...value,
                          [field.key]: event.target.value,
                        }))
                      }
                      value={draft[field.key] ?? ""}
                    >
                      {field.options?.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      disabled={pending}
                      onChange={(event) =>
                        setDraft((value) => ({
                          ...value,
                          [field.key]: event.target.value,
                        }))
                      }
                      required
                      type={field.type ?? "text"}
                      value={draft[field.key] ?? ""}
                    />
                  )}
                  {field.hint ? <small>{field.hint}</small> : null}
                </label>
              ))}
            </DrawerBody>
            <DrawerFooter>
              <button
                disabled={pending}
                onClick={closeEditor}
                type="button"
              >
                {messages.cancel}
              </button>
              <button disabled={pending} type="submit">
                {pending ? messages.processing : messages.save}
              </button>
            </DrawerFooter>
          </form>
        </DrawerContent>
      </Drawer>
      <ConfirmDialog
        cancelLabel={messages.cancel}
        closeOnConfirm={false}
        confirmLabel={messages.remove}
        confirmLoading={pending}
        description={messages.confirmDisable}
        onConfirm={() => void disable()}
        onOpenChange={(open) => {
          if (!open && !pending) setDisableTarget(null);
        }}
        open={Boolean(disableTarget)}
        title={messages.remove}
        tone="warning"
      />
    </section>
  );
}

function EntitlementsPage({
  messages,
  service,
}: {
  messages: Messages;
  service: SdkworkMembershipBackendService;
}) {
  const loader = useCallback(
    (query: MembershipBackendListQuery) => service.listEntitlements(query),
    [service],
  );
  const state = useMembershipPage(loader);
  return (
    <section className="manager-operations-page">
      <PageState
        error={state.error}
        loading={state.loading}
        messages={messages}
      >
        <div aria-label={messages.routes.entitlements[0]} className="manager-operations-table-wrap" role="region" tabIndex={0}>
          <table className="manager-operations-table">
            <caption className="sr-only">{messages.routes.entitlements[0]}</caption>
            <thead>
              <tr>
                <th>ID</th>
                <th>Code</th>
                <th>Membership</th>
                <th>Plan</th>
                <th>Quota</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {state.result.items.length ? (
                state.result.items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <code>{item.id}</code>
                    </td>
                    <td>
                      <strong>{item.code}</strong>
                    </td>
                    <td>{item.membershipId}</td>
                    <td>{item.planId}</td>
                    <td className="manager-numeric-cell">{item.quota}</td>
                    <td>
                      <span
                        className="manager-status-badge"
                        data-status={item.status}
                      >
                        {item.status}
                      </span>
                    </td>
                  </tr>
                ))
              ) : (
                <EmptyRow columns={6} messages={messages} />
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          messages={messages}
          page={state.page}
          pageInfo={state.result.pageInfo}
          setPage={state.setPage}
        />
      </PageState>
    </section>
  );
}

const PROGRAM_AUDIENCES: ReadonlyArray<MembershipProgramAudience> = [
  "angel",
  "board",
];

type ProgramDraft = {
  enabled: boolean;
  note: string;
  tierCaps: Record<string, string>;
  wecomId: string;
  wecomQrUrl: string;
};

function programLabel(
  audience: MembershipProgramAudience,
  messages: Messages,
): string {
  return audience === "angel"
    ? messages.programs.angel
    : messages.programs.board;
}

function ProgramsPage({
  messages,
  service,
}: {
  messages: Messages;
  service: SdkworkMembershipBackendService;
}) {
  const canManage = hasManagerPermission("commerce.memberships.manage");
  const [programs, setPrograms] = useState<
    AdminMembershipProgramItem[] | null
  >(null);
  const [error, setError] = useState(false);
  const [editing, setEditing] = useState<AdminMembershipProgramItem | null>(null);
  const [draft, setDraft] = useState<ProgramDraft | null>(null);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "error" | "success";
    message: string;
  } | null>(null);
  const load = useCallback(async () => {
    setError(false);
    const loaded = await Promise.all(
      PROGRAM_AUDIENCES.map((audience) =>
        service.getProgram(audience).catch(() => null),
      ),
    );
    const items = loaded.filter(
      (item): item is AdminMembershipProgramItem => item !== null,
    );
    setPrograms(items);
    if (items.length === 0) {
      setError(true);
      return false;
    }
    return true;
  }, [service]);
  useEffect(() => {
    void load();
  }, [load]);
  const begin = (program: AdminMembershipProgramItem) => {
    setEditing(program);
    setDraft({
      enabled: program.enabled,
      note: program.contact.note ?? "",
      tierCaps: Object.fromEntries(
        program.tiers.map((tier) => [tier.planId, tier.maxMembers]),
      ),
      wecomId: program.contact.wecomId ?? "",
      wecomQrUrl: program.contact.wecomQrUrl ?? "",
    });
  };
  const close = () => {
    if (pending) return;
    setEditing(null);
    setDraft(null);
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!editing || !draft) return;
    const mutation: AdminMembershipProgramMutation = {
      contact: {
        note: draft.note.trim(),
        wecomId: draft.wecomId.trim(),
        wecomQrUrl: draft.wecomQrUrl.trim(),
      },
      enabled: draft.enabled,
      tiers: editing.tiers.map((tier) => ({
        maxMembers: (draft.tierCaps[tier.planId] ?? tier.maxMembers).trim()
          || tier.maxMembers,
        planId: tier.planId,
      })),
    };
    setPending(true);
    setFeedback(null);
    try {
      await service.updateProgram(editing.audience, mutation);
      if (!(await load()))
        throw new Error("membership program refresh failed");
      setEditing(null);
      setDraft(null);
      setFeedback({ kind: "success", message: messages.mutationSuccess });
    } catch {
      setFeedback({ kind: "error", message: messages.mutationError });
    } finally {
      setPending(false);
    }
  };
  return (
    <section className="manager-operations-page">
      {feedback ? (
        <p
          className={`manager-feedback manager-feedback--${feedback.kind}`}
          role={feedback.kind === "error" ? "alert" : "status"}
        >
          {feedback.message}
        </p>
      ) : null}
      <p className="manager-operations-note">{messages.routes.programs[1]}</p>
      <PageState
        error={error}
        loading={!programs && !error}
        messages={messages}
      >
        <div className="manager-detail-grid">
          {(programs ?? []).map((program) => (
            <article key={program.audience}>
              <h2>{programLabel(program.audience, messages)}</h2>
              <dl>
                <div>
                  <dt>{messages.programs.enabled}</dt>
                  <dd>
                    <span
                      className="manager-status-badge"
                      data-status={program.enabled ? "active" : "inactive"}
                    >
                      {program.enabled
                        ? messages.programs.enabledOn
                        : messages.programs.enabledOff}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>{messages.programs.wecomId}</dt>
                  <dd>{program.contact.wecomId || "-"}</dd>
                </div>
                <div>
                  <dt>{messages.programs.wecomQrUrl}</dt>
                  <dd>{program.contact.wecomQrUrl || "-"}</dd>
                </div>
                <div>
                  <dt>{messages.programs.contactNote}</dt>
                  <dd>{program.contact.note || "-"}</dd>
                </div>
              </dl>
              <h3 className="manager-detail-section-title">
                {messages.programs.tiers}
              </h3>
              <div
                aria-label={`${programLabel(program.audience, messages)} ${messages.programs.tiers}`}
                className="manager-operations-table-wrap"
                role="region"
                tabIndex={0}
              >
                <table className="manager-operations-table">
                  <thead>
                    <tr>
                      <th>{messages.programs.tierName}</th>
                      <th>{messages.programs.tierRank}</th>
                      <th>{messages.programs.tierCap}</th>
                      <th>{messages.programs.tierJoined}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {program.tiers.length ? (
                      program.tiers.map((tier) => (
                        <tr key={tier.planId}>
                          <td>
                            <strong>{tier.name}</strong>
                            <small>{tier.planCode}</small>
                          </td>
                          <td>{tier.rank}</td>
                          <td className="manager-numeric-cell">
                            {tier.maxMembers === "0"
                              ? messages.programs.uncapped
                              : tier.maxMembers}
                          </td>
                          <td className="manager-numeric-cell">
                            {tier.memberCount}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <EmptyRow columns={4} messages={messages} />
                    )}
                  </tbody>
                </table>
              </div>
              {canManage ? (
                <div className="manager-operations-actions">
                  <button onClick={() => begin(program)} type="button">
                    {messages.programs.editProgram}
                  </button>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      </PageState>
      <Drawer
        open={Boolean(editing && draft)}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DrawerContent size="md">
          <form
            className="manager-drawer-form"
            onSubmit={(event) => void submit(event)}
          >
            <DrawerHeader>
              <DrawerTitle>{messages.programs.editProgram}</DrawerTitle>
              <DrawerDescription>
                {editing ? programLabel(editing.audience, messages) : ""}
              </DrawerDescription>
            </DrawerHeader>
            <DrawerBody className="manager-drawer-fields">
              {draft && editing ? (
                <>
                  <label className="manager-drawer-field">
                    {messages.programs.enabled}
                    <select
                      disabled={pending}
                      onChange={(event) =>
                        setDraft({ ...draft, enabled: event.target.value === "on" })
                      }
                      value={draft.enabled ? "on" : "off"}
                    >
                      <option value="on">{messages.programs.enabledOn}</option>
                      <option value="off">{messages.programs.enabledOff}</option>
                    </select>
                  </label>
                  {editing.tiers.map((tier) => (
                    <label
                      className="manager-drawer-field"
                      key={tier.planId}
                    >
                      {`${tier.name} · ${messages.programs.tierCap}`}
                      <input
                        disabled={pending}
                        min={0}
                        onChange={(event) =>
                          setDraft({
                            ...draft,
                            tierCaps: {
                              ...draft.tierCaps,
                              [tier.planId]: event.target.value,
                            },
                          })
                        }
                        required
                        type="number"
                        value={draft.tierCaps[tier.planId] ?? tier.maxMembers}
                      />
                      <small>{messages.programs.tierCapHint}</small>
                    </label>
                  ))}
                  <label className="manager-drawer-field">
                    {messages.programs.wecomId}
                    <input
                      disabled={pending}
                      onChange={(event) =>
                        setDraft({ ...draft, wecomId: event.target.value })
                      }
                      value={draft.wecomId}
                    />
                  </label>
                  <label className="manager-drawer-field">
                    {messages.programs.wecomQrUrl}
                    <input
                      disabled={pending}
                      onChange={(event) =>
                        setDraft({ ...draft, wecomQrUrl: event.target.value })
                      }
                      type="url"
                      value={draft.wecomQrUrl}
                    />
                  </label>
                  <label className="manager-drawer-field">
                    {messages.programs.contactNote}
                    <input
                      disabled={pending}
                      onChange={(event) =>
                        setDraft({ ...draft, note: event.target.value })
                      }
                      value={draft.note}
                    />
                    <small>{messages.programs.contactHint}</small>
                  </label>
                </>
              ) : null}
            </DrawerBody>
            <DrawerFooter>
              <button disabled={pending} onClick={close} type="button">
                {messages.cancel}
              </button>
              <button disabled={pending} type="submit">
                {pending ? messages.processing : messages.save}
              </button>
            </DrawerFooter>
          </form>
        </DrawerContent>
      </Drawer>
    </section>
  );
}

function isQualificationAudience(audience: string | undefined): boolean {
  return audience === "angel" || audience === "board";
}

function formatTermYears(durationDays: string): string {
  const days = Number(durationDays);
  if (!Number.isFinite(days) || days <= 0) return durationDays;
  const years = days / 365;
  return Number.isInteger(years) ? String(years) : String(Number(years.toFixed(2)));
}

function toTermDurationDays(years: string, fallback: string | undefined): string {
  const parsed = Number(years);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback ?? "";
  return String(Math.round(parsed * 365));
}

/**
 * Preserve the stored day count when the operator did not touch the year field,
 * so re-saving an odd term (for example 100 days) cannot drift by rounding.
 */
function resolvePackageTermDays(
  years: string,
  record: AdminMembershipPackageItem | undefined,
  audience: string,
): string {
  if (!isQualificationAudience(record?.audience ?? audience)) return years;
  if (record && years === formatTermYears(record.durationDays)) {
    return record.durationDays;
  }
  return toTermDurationDays(years, record?.durationDays);
}

function toAudienceFilter(value: string): MembershipAudience | "" {
  return value === "personal" ||
    value === "team" ||
    value === "angel" ||
    value === "board"
    ? value
    : "";
}

type CatalogStatus = "active" | "inactive" | "disabled";

function toCatalogStatus(value: string): CatalogStatus {
  return value === "inactive" || value === "disabled" ? value : "active";
}

type CatalogBillingCycle = NonNullable<
  AdminMembershipPackageMutation["billingCycle"]
>;

/** Keep a stored recurrence cycle; an empty or unknown value stays omitted. */
function toCatalogBillingCycle(
  value: string,
): CatalogBillingCycle | undefined {
  return value === "once" ||
    value === "day" ||
    value === "week" ||
    value === "month" ||
    value === "quarter" ||
    value === "year"
    ? value
    : undefined;
}

function toCatalogCategory(
  value: string,
  audience: string | undefined,
): AdminMembershipPackageMutation["category"] {
  if (value === "token" || value === "community" || value === "investment") {
    return value;
  }
  return isQualificationAudience(audience) ? "investment" : "community";
}

function toCatalogAudience(value: string): MembershipAudience {
  return value === "team" || value === "angel" || value === "board"
    ? value
    : "personal";
}

function catalogCategoryField(
  messages: Messages,
  defaultValue: string,
): FieldDefinition {
  return {
    key: "category",
    label: messages.fields.category,
    type: "select",
    defaultValue,
    options: [
      { value: "token", label: messages.categories.token },
      { value: "community", label: messages.categories.community },
      { value: "investment", label: messages.categories.investment },
    ],
  };
}

function catalogAudienceField(
  messages: Messages,
  defaultValue: string,
): FieldDefinition {
  return {
    key: "audience",
    label: messages.audience.label,
    type: "select",
    defaultValue,
    options: [
      { value: "personal", label: messages.audience.personal },
      { value: "team", label: messages.audience.team },
      { value: "angel", label: messages.audience.angel },
      { value: "board", label: messages.audience.board },
    ],
  };
}

function buildPackageFields(
  messages: Messages,
  years: boolean,
): FieldDefinition[] {
  return [
    { key: "code", label: messages.fields.code },
    { key: "name", label: messages.fields.name },
    {
      key: "durationDays",
      label: years ? messages.fields.termYears : messages.fields.termDays,
      type: "number",
      hint: years ? messages.fields.termYearsHint : messages.fields.termDaysHint,
    },
    { key: "status", label: messages.fields.status },
    catalogCategoryField(messages, years ? "investment" : "community"),
    {
      key: "discount",
      label: messages.fields.discount,
      type: "number",
      defaultValue: "100",
      hint: messages.fields.discountHint,
    },
    { key: "packageGroupId", label: messages.fields.packageGroup },
    { key: "planId", label: messages.fields.plan },
    { key: "priceAmount", label: messages.fields.price, type: "number" },
    { key: "currencyCode", label: messages.fields.currency },
  ];
}

function PackagesPage({
  messages,
  service,
}: {
  messages: Messages;
  service: SdkworkMembershipBackendService;
}) {
  const [audience, setAudience] = useState<MembershipAudience | "">("");
  const loader = useCallback(
    (query: MembershipBackendListQuery) =>
      service.listPackages({ ...query, audience: audience || undefined }),
    [audience, service],
  );
  const adapter = useMemo<CatalogFieldAdapter<AdminMembershipPackageItem>>(
    () => ({
      fieldsFor: (record) =>
        buildPackageFields(
          messages,
          isQualificationAudience(record?.audience ?? audience),
        ),
      formatCell: (record, field) => {
        const recordValue = record as unknown as Record<string, unknown>;
        const value = String(recordValue[field.key] ?? "");
        if (field.key !== "durationDays") return value || "-";
        if (!value) return "-";
        return isQualificationAudience(record.audience)
          ? `${formatTermYears(value)}${messages.fields.termYearsUnit}`
          : `${value}${messages.fields.termDaysUnit}`;
      },
      toDraft: (record) => ({
        category: record.category,
        code: record.code,
        currencyCode: record.currencyCode,
        discount: String(record.discount),
        durationDays: isQualificationAudience(record.audience)
          ? formatTermYears(record.durationDays)
          : record.durationDays,
        name: record.name,
        packageGroupId: record.packageGroupId,
        planId: record.planId,
        priceAmount: record.priceAmount,
        status: record.status,
      }),
      toInput: (draft, record) => ({
        ...draft,
        // The package mutation derives its recurrence cycle from the duration
        // when the field is omitted, and that default never means "once". A
        // one-time board package would therefore turn into a recurring
        // subscription on the next save, so keep the stored cycle verbatim.
        billingCycle: record?.billingCycle ?? "",
        durationDays: resolvePackageTermDays(
          draft.durationDays ?? "",
          record,
          audience,
        ),
      }),
    }),
    [audience, messages],
  );
  return (
    <CatalogCrudPage<AdminMembershipPackageItem>
      adapter={adapter}
      description={messages.routes.packages[1]}
      fields={buildPackageFields(messages, isQualificationAudience(audience))}
      filter={{
        label: messages.audience.label,
        onChange: (value) => setAudience(toAudienceFilter(value)),
        options: [
          { value: "", label: messages.audience.all },
          { value: "personal", label: messages.audience.personal },
          { value: "team", label: messages.audience.team },
          { value: "angel", label: messages.audience.angel },
          { value: "board", label: messages.audience.board },
        ],
        value: audience,
      }}
      list={loader}
      create={(input) => service.createPackage(toPackageMutation(input, audience))}
      update={(id, input) =>
        service.updatePackage(id, toPackageMutation(input, audience))
      }
      messages={messages}
      tableLabel={messages.routes.packages[0]}
    />
  );
}

function toPlanMutation(
  input: Record<string, string>,
): AdminMembershipPlanMutation {
  return {
    audience: toCatalogAudience(input.audience ?? ""),
    category: toCatalogCategory(input.category ?? "", input.audience),
    code: input.code ?? "",
    name: input.name ?? "",
    rank: input.rank ?? "",
    status: toCatalogStatus(input.status ?? ""),
  };
}

function toPackageGroupMutation(
  input: Record<string, string>,
): AdminMembershipPackageGroupMutation {
  return {
    audience: toCatalogAudience(input.audience ?? ""),
    billingCycle: input.billingCycle ?? "",
    category: toCatalogCategory(input.category ?? "", input.audience),
    code: input.code ?? "",
    durationDays: input.durationDays ?? "",
    name: input.name ?? "",
    sortWeight: input.sortWeight ?? "",
    status: toCatalogStatus(input.status ?? ""),
  };
}

function toPackageMutation(
  input: Record<string, string>,
  audience: string | undefined,
): AdminMembershipPackageMutation {
  const rawDiscount = (input.discount ?? "").trim();
  const parsedDiscount = Number(rawDiscount);
  const billingCycle = toCatalogBillingCycle(input.billingCycle ?? "");
  return {
    category: toCatalogCategory(input.category ?? "", audience),
    code: input.code ?? "",
    currencyCode: input.currencyCode ?? "",
    discount:
      rawDiscount.length > 0 && Number.isFinite(parsedDiscount)
        ? Math.min(100, Math.max(1, Math.round(parsedDiscount)))
        : 100,
    durationDays: input.durationDays ?? "",
    name: input.name ?? "",
    packageGroupId: input.packageGroupId ?? "",
    planId: input.planId ?? "",
    priceAmount: input.priceAmount ?? "",
    status: toCatalogStatus(input.status ?? ""),
    ...(billingCycle === undefined ? {} : { billingCycle }),
  };
}

export function createSdkworkManagerMembershipAdminContribution(
  locale: string,
): AdminModuleContribution {
  const messages = resolveMembershipMessages(locale);
  const service = getManagerMembershipBackendService();
  const routeGroups = {
    entitlements: {
      id: "entitlements",
      label: messages.navigationGroups.entitlements,
    },
    members: {
      id: "member-operations",
      label: messages.navigationGroups.operations,
    },
    overview: {
      id: "member-operations",
      label: messages.navigationGroups.operations,
    },
    packageGroups: {
      id: "membership-catalog",
      label: messages.navigationGroups.catalog,
    },
    packages: {
      id: "membership-catalog",
      label: messages.navigationGroups.catalog,
    },
    programs: {
      id: "membership-catalog",
      label: messages.navigationGroups.catalog,
    },
    plans: {
      id: "membership-catalog",
      label: messages.navigationGroups.catalog,
    },
  } satisfies Record<
    keyof typeof messages.routes,
    { id: string; label: string }
  >;
  const route = (
    key: keyof typeof messages.routes,
    Component: () => ReactNode,
  ) => ({
    Component,
    description: messages.routes[key][1],
    id: `commerce.memberships.${key}`,
    label: messages.routes[key][0],
    navigationGroups: [routeGroups[key]],
    path: `/admin/memberships/${key === "packageGroups" ? "package-groups" : key}`,
    requiredPermissions: ["commerce.memberships.read"],
  });
  const planFields: FieldDefinition[] = [
    { key: "code", label: messages.fields.code },
    { key: "name", label: messages.fields.name },
    { key: "rank", label: messages.fields.rank },
    { key: "status", label: messages.fields.status },
    catalogCategoryField(messages, "community"),
    catalogAudienceField(messages, "personal"),
  ];
  const groupFields: FieldDefinition[] = [
    { key: "code", label: messages.fields.code },
    { key: "name", label: messages.fields.name },
    { key: "billingCycle", label: messages.fields.billingCycle },
    { key: "durationDays", label: messages.fields.termDays },
    { key: "sortWeight", label: messages.fields.weight },
    { key: "status", label: messages.fields.status },
    catalogCategoryField(messages, "community"),
    catalogAudienceField(messages, "personal"),
  ];
  return {
    access: {
      permissionMode: "any",
      requiredPermissions: [
        "commerce.memberships.read",
        "commerce.memberships.manage",
      ],
    },
    capability: "membership-operations",
    commercial: {
      entitlementKey: "sdkwork.membership.admin",
      releaseChannel: "stable",
      tier: "professional",
    },
    defaultPath: "/admin/memberships/overview",
    displayName: messages.displayName,
    domain: "commerce",
    header: { description: messages.description, title: messages.title },
    id: "commerce.memberships",
    packageName: "@sdkwork/manager-pc-admin-membership",
    pathPrefix: "/admin/memberships",
    routes: [
      route("overview", () => (
        <MembershipOverview messages={messages} service={service} />
      )),
      route("members", () => (
        <MembersPage messages={messages} service={service} />
      )),
      {
        Component: () => (
          <MemberDetailPage messages={messages} service={service} />
        ),
        description: messages.routes.members[1],
        id: "commerce.memberships.member-detail",
        label: messages.details,
        navigationVisible: false,
        path: "/admin/memberships/members/:id",
        requiredPermissions: ["commerce.memberships.read"],
      },
      route("plans", () => (
        <CatalogCrudPage<AdminMembershipPlanItem>
          description={messages.routes.plans[1]}
          fields={planFields}
          list={(query) => service.listPlans(query)}
          create={(input) => service.createPlan(toPlanMutation(input))}
          update={(id, input) => service.updatePlan(id, toPlanMutation(input))}
          messages={messages}
          tableLabel={messages.routes.plans[0]}
        />
      )),
      route("packageGroups", () => (
        <CatalogCrudPage<AdminMembershipPackageGroupItem>
          description={messages.routes.packageGroups[1]}
          fields={groupFields}
          list={(query) => service.listPackageGroups(query)}
          create={(input) =>
            service.createPackageGroup(toPackageGroupMutation(input))
          }
          update={(id, input) =>
            service.updatePackageGroup(id, toPackageGroupMutation(input))
          }
          messages={messages}
          tableLabel={messages.routes.packageGroups[0]}
        />
      )),
      route("packages", () => (
        <PackagesPage messages={messages} service={service} />
      )),
      route("programs", () => (
        <ProgramsPage messages={messages} service={service} />
      )),
      route("entitlements", () => (
        <EntitlementsPage messages={messages} service={service} />
      )),
    ],
    surface: "backend-admin",
  };
}

export * from "./i18n";
