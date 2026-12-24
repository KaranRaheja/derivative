use axum::body::Bytes;
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post, put};
use axum::{Json, Router};
use serde::Deserialize;
use serde_json::{json, Value};
use std::net::SocketAddr;
use std::sync::Arc;
use studio_core::config::StudioPaths;
use studio_core::models::{
    AccountLoginStatus, DiscoveredModelsResponse, HealthResponse, LiveUsageResponse, Project,
    ProjectCheckpoint, ProjectFileContentResponse, ProjectFilesResponse, StyleKit,
};
use studio_core::pipeline::{
    aggregate_projects, design_style_with_llm, get_chapter_media_state, read_chapter_source,
    spawn_create_project_job, spawn_critique_job, spawn_generate_idea_job, spawn_render_job,
    spawn_revert_job, suggest_cue_with_llm, write_chapter_source, AggregateProjectRequest,
    ChapterMediaState, CreateProjectRequest, CritiqueRequest, DesignStyleRequest,
    DesignStyleResponse, GenerateIdeaRequest, JobManager, JobStatusView, RenderRequest,
    RevertRequest, SuggestCueRequest,
};
use studio_core::store::{ProjectStore, StoreError};
use studio_core::usage::{
    discover_models, inspect_live_usage, inspect_plugin_health, LoginManager,
};
use tower_http::cors::CorsLayer;
use tower_http::services::{ServeDir, ServeFile};
use tracing_subscriber::EnvFilter;

#[derive(Clone)]
struct AppState {
    store: Arc<ProjectStore>,
    paths: StudioPaths,
    jobs: Arc<JobManager>,
    logins: Arc<LoginManager>,
}

struct ApiError(StatusCode, String);

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (self.0, Json(json!({ "error": self.1 }))).into_response()
    }
}

impl From<StoreError> for ApiError {
    fn from(err: StoreError) -> Self {
        match err {
            StoreError::NotFound(msg) => Self(StatusCode::NOT_FOUND, msg),
            StoreError::InvalidInput(msg) => Self(StatusCode::BAD_REQUEST, msg),
            StoreError::Json(e) => Self(StatusCode::BAD_REQUEST, e.to_string()),
            StoreError::Io(e) => Self(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
        }
    }
}

#[derive(Debug, Deserialize, Default)]
struct AspectQuery {
    aspect: Option<String>,
}

#[derive(Debug, Deserialize)]
struct FilePathQuery {
    path: String,
}

#[derive(Debug, Deserialize)]
struct FileContentPayload {
    content: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SourcePayload {
    source_code: String,
}

#[derive(Debug, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct LoginRequest {
    #[serde(default)]
    no_browser: bool,
}

async fn get_health(State(state): State<AppState>) -> Json<HealthResponse> {
    let (ffmpeg_path, plugin_health) = inspect_plugin_health(&state.paths).await;
    Json(HealthResponse {
        status: "ok".to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        repo_root: state.paths.repo_root.display().to_string(),
        ffmpeg_path,
        plugin_health,
    })
}

async fn get_usage() -> Json<LiveUsageResponse> {
    Json(inspect_live_usage().await)
}

async fn get_models() -> Json<DiscoveredModelsResponse> {
    Json(discover_models().await)
}

async fn post_account_login(
    State(state): State<AppState>,
    Path(id): Path<String>,
    body: Bytes,
) -> Result<(StatusCode, Json<AccountLoginStatus>), ApiError> {
    let req: LoginRequest = if body.iter().all(|b| b.is_ascii_whitespace()) {
        LoginRequest::default()
    } else {
        serde_json::from_slice(&body)
            .map_err(|e| ApiError(StatusCode::BAD_REQUEST, format!("Invalid JSON body: {e}")))?
    };
    let status = state
        .logins
        .start_login(&id, req.no_browser)
        .await
        .map_err(|e| ApiError(StatusCode::BAD_REQUEST, e))?;
    Ok((StatusCode::ACCEPTED, Json(status)))
}

async fn get_account_login_status(
    State(state): State<AppState>,
    Path(login_id): Path<String>,
) -> Result<Json<AccountLoginStatus>, ApiError> {
    let status = state.logins.get_login_status(&login_id).await.ok_or_else(|| {
        ApiError(
            StatusCode::NOT_FOUND,
            format!("Login session '{login_id}' not found"),
        )
    })?;
    Ok(Json(status))
}

async fn post_account_logout(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<LiveUsageResponse>, ApiError> {
    let usage = state
        .logins
        .logout_account(&id)
        .await
        .map_err(|e| ApiError(StatusCode::BAD_REQUEST, e))?;
    Ok(Json(usage))
}

async fn post_setup_reset(State(state): State<AppState>) -> Result<Json<Value>, ApiError> {
    let settings_path = state.paths.settings_file();
    match std::fs::remove_file(&settings_path) {
        Ok(()) => {}
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => {}
        Err(err) => {
            return Err(ApiError(
                StatusCode::INTERNAL_SERVER_ERROR,
                format!("Failed to reset studio settings: {err}"),
            ));
        }
    }
    Ok(Json(json!({ "ok": true, "settingsReset": true })))
}

async fn list_projects(State(state): State<AppState>) -> Result<Json<Vec<Project>>, ApiError> {
    let projects = state.store.list_projects()?;
    Ok(Json(projects))
}

async fn put_project(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(mut project): Json<Project>,
) -> Result<Json<Project>, ApiError> {
    if project.id.is_empty() {
        project.id = id;
    } else if project.id != id {
        return Err(ApiError(
            StatusCode::BAD_REQUEST,
            format!("Path id '{id}' does not match payload id '{}'", project.id),
        ));
    }
    let saved = state.store.save_project(&project)?;
    Ok(Json(saved))
}

async fn delete_project(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    let deleted = state.store.delete_project(&id)?;
    if deleted {
        Ok(Json(json!({ "deleted": true, "id": id })))
    } else {
        Err(ApiError(
            StatusCode::NOT_FOUND,
            format!("Project '{id}' not found"),
        ))
    }
}

async fn list_checkpoints(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Vec<ProjectCheckpoint>>, ApiError> {
    let checkpoints = state.store.list_checkpoints(&id)?;
    Ok(Json(checkpoints))
}

async fn post_checkpoint(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(cp): Json<ProjectCheckpoint>,
) -> Result<(StatusCode, Json<ProjectCheckpoint>), ApiError> {
    let saved = state.store.save_checkpoint(&id, cp)?;
    Ok((StatusCode::CREATED, Json(saved)))
}

async fn delete_checkpoint(
    State(state): State<AppState>,
    Path((id, cp_id)): Path<(String, String)>,
) -> Result<Json<Value>, ApiError> {
    let deleted = state.store.delete_checkpoint(&id, &cp_id)?;
    if deleted {
        Ok(Json(json!({ "deleted": true, "id": cp_id })))
    } else {
        Err(ApiError(
            StatusCode::NOT_FOUND,
            format!("Checkpoint '{cp_id}' not found"),
        ))
    }
}

async fn list_styles(State(state): State<AppState>) -> Result<Json<Vec<StyleKit>>, ApiError> {
    let styles = state.store.list_style_kits()?;
    Ok(Json(styles))
}

async fn put_style(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(mut kit): Json<StyleKit>,
) -> Result<Json<StyleKit>, ApiError> {
    if kit.id.is_empty() {
        kit.id = id;
    } else if kit.id != id {
        return Err(ApiError(
            StatusCode::BAD_REQUEST,
            format!("Path id '{id}' does not match payload id '{}'", kit.id),
        ));
    }
    let saved = state.store.save_style_kit(&kit)?;
    Ok(Json(saved))
}

async fn get_settings(State(state): State<AppState>) -> Result<Json<Value>, ApiError> {
    let val = state.store.load_settings()?.unwrap_or(Value::Null);
    Ok(Json(val))
}

async fn put_settings(
    State(state): State<AppState>,
    Json(val): Json<Value>,
) -> Result<Json<Value>, ApiError> {
    state.store.save_settings(&val)?;
    Ok(Json(val))
}

async fn post_create_project(
    State(state): State<AppState>,
    Json(req): Json<CreateProjectRequest>,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    let job_id = spawn_create_project_job(state.store.clone(), state.jobs.clone(), req).await?;
    Ok((StatusCode::ACCEPTED, Json(json!({ "jobId": job_id }))))
}

async fn post_aggregate_projects(
    State(state): State<AppState>,
    Json(req): Json<AggregateProjectRequest>,
) -> Result<(StatusCode, Json<Project>), ApiError> {
    let project = aggregate_projects(&state.store, req)?;
    Ok((StatusCode::CREATED, Json(project)))
}

async fn delete_chapter(
    State(state): State<AppState>,
    Path((id, ch)): Path<(String, String)>,
) -> Result<Json<Value>, ApiError> {
    let deleted = state.store.delete_chapter_dir(&id, &ch)?;
    Ok(Json(json!({ "deleted": deleted, "chapterId": ch })))
}

async fn get_project_files(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<ProjectFilesResponse>, ApiError> {
    let files = state.store.list_project_files(&id)?;
    Ok(Json(files))
}

async fn get_project_file(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Query(query): Query<FilePathQuery>,
) -> Result<Json<ProjectFileContentResponse>, ApiError> {
    let file = state.store.read_project_file(&id, &query.path)?;
    Ok(Json(file))
}

async fn put_project_file(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Query(query): Query<FilePathQuery>,
    Json(payload): Json<FileContentPayload>,
) -> Result<Json<ProjectFileContentResponse>, ApiError> {
    let file = state
        .store
        .write_project_file(&id, &query.path, &payload.content)?;
    Ok(Json(file))
}

async fn post_generate_idea(
    State(state): State<AppState>,
    Json(req): Json<GenerateIdeaRequest>,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    let job_id = spawn_generate_idea_job(state.store.clone(), state.jobs.clone(), req).await?;
    Ok((StatusCode::ACCEPTED, Json(json!({ "jobId": job_id }))))
}

async fn post_suggest_cue(
    State(state): State<AppState>,
    Json(req): Json<SuggestCueRequest>,
) -> Result<Json<Value>, ApiError> {
    let suggestion = suggest_cue_with_llm(&state.paths, req)
        .await
        .map_err(|e| ApiError(StatusCode::BAD_GATEWAY, e))?;
    Ok(Json(suggestion))
}

async fn post_design_style(
    State(state): State<AppState>,
    Json(req): Json<DesignStyleRequest>,
) -> Result<Json<DesignStyleResponse>, ApiError> {
    let designed = design_style_with_llm(&state.paths, req)
        .await
        .map_err(|e| ApiError(StatusCode::BAD_GATEWAY, e))?;
    Ok(Json(designed))
}

async fn get_chapter_media(
    State(state): State<AppState>,
    Path((id, ch)): Path<(String, String)>,
    Query(query): Query<AspectQuery>,
) -> Result<Json<ChapterMediaState>, ApiError> {
    let aspect = query.aspect.as_deref().unwrap_or("16:9");
    let media = get_chapter_media_state(&state.store, &id, &ch, aspect)?;
    Ok(Json(media))
}

async fn get_chapter_source(
    State(state): State<AppState>,
    Path((id, ch)): Path<(String, String)>,
    Query(query): Query<AspectQuery>,
) -> Result<Json<Value>, ApiError> {
    let aspect = query.aspect.as_deref().unwrap_or("16:9");
    let source = read_chapter_source(&state.store, &id, &ch, aspect)?;
    Ok(Json(json!({ "sourceCode": source })))
}

async fn put_chapter_source(
    State(state): State<AppState>,
    Path((id, ch)): Path<(String, String)>,
    Query(query): Query<AspectQuery>,
    Json(payload): Json<SourcePayload>,
) -> Result<Json<Value>, ApiError> {
    let aspect = query.aspect.as_deref().unwrap_or("16:9");
    write_chapter_source(&state.store, &id, &ch, aspect, &payload.source_code)?;
    Ok(Json(json!({ "saved": true })))
}

async fn post_chapter_render(
    State(state): State<AppState>,
    Path((id, ch)): Path<(String, String)>,
    Json(req): Json<RenderRequest>,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    let job_id = spawn_render_job(state.store.clone(), state.jobs.clone(), id, ch, req).await?;
    Ok((StatusCode::ACCEPTED, Json(json!({ "jobId": job_id }))))
}

async fn post_chapter_critique(
    State(state): State<AppState>,
    Path((id, ch)): Path<(String, String)>,
    Json(req): Json<CritiqueRequest>,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    let job_id = spawn_critique_job(state.store.clone(), state.jobs.clone(), id, ch, req).await?;
    Ok((StatusCode::ACCEPTED, Json(json!({ "jobId": job_id }))))
}

async fn post_snapshot_revert(
    State(state): State<AppState>,
    Path((id, ch, turn_id)): Path<(String, String, String)>,
    Json(req): Json<RevertRequest>,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    let job_id =
        spawn_revert_job(state.store.clone(), state.jobs.clone(), id, ch, turn_id, req).await?;
    Ok((StatusCode::ACCEPTED, Json(json!({ "jobId": job_id }))))
}

async fn get_job(
    State(state): State<AppState>,
    Path(job_id): Path<String>,
) -> Result<Json<JobStatusView>, ApiError> {
    let status = state
        .jobs
        .get_job(&job_id)
        .await
        .ok_or_else(|| ApiError(StatusCode::NOT_FOUND, format!("Job '{job_id}' not found")))?;
    Ok(Json(status))
}

async fn post_cancel_job(
    State(state): State<AppState>,
    Path(job_id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    let cancelled = state.jobs.cancel_job(&job_id).await;
    if cancelled {
        Ok(Json(json!({ "cancelled": true, "jobId": job_id })))
    } else {
        Err(ApiError(
            StatusCode::NOT_FOUND,
            format!("Job '{job_id}' not found"),
        ))
    }
}

async fn ws_job(
    State(state): State<AppState>,
    Path(job_id): Path<String>,
    ws: WebSocketUpgrade,
) -> Response {
    ws.on_upgrade(move |socket| handle_ws_job(socket, state.jobs, job_id))
}

async fn handle_ws_job(mut socket: WebSocket, jobs: Arc<JobManager>, job_id: String) {
    let Some((current, mut rx)) = jobs.subscribe(&job_id).await else {
        let msg = json!({ "error": format!("Job '{job_id}' not found") }).to_string();
        let _ = socket.send(Message::Text(msg.into())).await;
        return;
    };

    if let Ok(payload) = serde_json::to_string(&current) {
        if socket.send(Message::Text(payload.into())).await.is_err() {
            return;
        }
    }
    if current.status != "running" {
        return;
    }

    while let Ok(update) = rx.recv().await {
        if let Ok(payload) = serde_json::to_string(&update) {
            if socket.send(Message::Text(payload.into())).await.is_err() {
                break;
            }
        }
        if update.status != "running" {
            break;
        }
    }
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| EnvFilter::new("studio_server=info,tower_http=info")),
        )
        .init();

    let paths = StudioPaths::detect();
    let store = Arc::new(ProjectStore::new(paths.clone()));
    let jobs = Arc::new(JobManager::new());
    let logins = Arc::new(LoginManager::new());
    let web_dist_dir = paths.web_dist_dir();
    let index_file = web_dist_dir.join("index.html");
    let projects_dir = paths.projects_dir();

    tracing::info!(repo_root = %paths.repo_root.display(), "Detected Derivative repo root");

    let state = AppState {
        store,
        paths,
        jobs,
        logins,
    };
    let spa = ServeDir::new(&web_dist_dir).not_found_service(ServeFile::new(index_file));

    let app = Router::new()
        .route("/api/health", get(get_health))
        .route("/api/usage", get(get_usage))
        .route("/api/models", get(get_models))
        .route("/api/accounts/login/{login_id}", get(get_account_login_status))
        .route("/api/accounts/{id}/login", post(post_account_login))
        .route("/api/accounts/{id}/logout", post(post_account_logout))
        .route("/api/setup/reset", post(post_setup_reset))
        .route("/api/projects", get(list_projects))
        .route("/api/projects/create", post(post_create_project))
        .route("/api/projects/aggregate", post(post_aggregate_projects))
        .route("/api/projects/{id}", put(put_project).delete(delete_project))
        .route("/api/projects/{id}/chapters/{ch}", delete(delete_chapter))
        .route("/api/projects/{id}/files", get(get_project_files))
        .route(
            "/api/projects/{id}/file",
            get(get_project_file).put(put_project_file),
        )
        .route(
            "/api/projects/{id}/checkpoints",
            get(list_checkpoints).post(post_checkpoint),
        )
        .route(
            "/api/projects/{id}/checkpoints/{cp_id}",
            delete(delete_checkpoint),
        )
        .route("/api/styles", get(list_styles))
        .route("/api/styles/{id}", put(put_style))
        .route("/api/settings", get(get_settings).put(put_settings))
        .route("/api/llm/generate-idea", post(post_generate_idea))
        .route("/api/llm/suggest-cue", post(post_suggest_cue))
        .route("/api/llm/design-style", post(post_design_style))
        .route(
            "/api/projects/{id}/chapters/{ch}/media",
            get(get_chapter_media),
        )
        .route(
            "/api/projects/{id}/chapters/{ch}/source",
            get(get_chapter_source).put(put_chapter_source),
        )
        .route(
            "/api/projects/{id}/chapters/{ch}/render",
            post(post_chapter_render),
        )
        .route(
            "/api/projects/{id}/chapters/{ch}/critique",
            post(post_chapter_critique),
        )
        .route(
            "/api/projects/{id}/chapters/{ch}/snapshots/{turn_id}/revert",
            post(post_snapshot_revert),
        )
        .route("/api/jobs/{job_id}", get(get_job))
        .route("/api/jobs/{job_id}/cancel", post(post_cancel_job))
        .route("/api/ws/jobs/{job_id}", get(ws_job))
        .layer(CorsLayer::permissive())
        .nest_service("/media/projects", ServeDir::new(projects_dir))
        .fallback_service(spa)
        .with_state(state);

    let port: u16 = std::env::var("STUDIO_PORT")
        .ok()
        .and_then(|s| s.trim().parse().ok())
        .unwrap_or(4242);
    let addr = SocketAddr::from(([127, 0, 0, 1], port));

    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("Failed to bind TCP listener");
    tracing::info!("Derivative Studio server listening on http://{addr}");

    axum::serve(listener, app).await.expect("Server error");
}
