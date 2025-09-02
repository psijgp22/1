from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from jinja2 import Environment, FileSystemLoader, select_autoescape
from app.db.session import init_db
from app.api.tasks import router as tasks_router
from app.api.chat import router as chat_router

app = FastAPI(title="AI Task Assistant")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

templates_env = Environment(
    loader=FileSystemLoader("app/static"),
    autoescape=select_autoescape(["html", "xml"]),
)

@app.get("/", response_class=HTMLResponse)
def index():
    template = templates_env.get_template("index.html")
    return template.render()

app.mount("/static", StaticFiles(directory="app/static"), name="static")


@app.on_event("startup")
def on_startup():
    init_db()


app.include_router(tasks_router)
app.include_router(chat_router)
