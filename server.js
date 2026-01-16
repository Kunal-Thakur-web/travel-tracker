import express from "express";
import bodyParser from "body-parser";
import pg from "pg";
import dotenv from "dotenv";
dotenv.config();
import session from "express-session";


const app = express();
const port = process.env.PORT ||3000;
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static("public"));

app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
}));


const db = new pg.Client({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  database: process.env.DB_NAME,
  password: process.env.DB_PASSWORD,
  port: process.env.DB_PORT,
  ssl:
    process.env.NODE_ENV === "production"
      ? { rejectUnauthorized: false }
      : false,
});
db.connect();



async function getVisitedCountries(userId) {
  const result = await db.query(
    `SELECT c.country_code
     FROM visited_countries vc
     JOIN countries c ON c.id = vc.country_id
     WHERE vc.user_id = $1`,
    [userId]
  );

  return result.rows.map(row => row.country_code);
}


async function reqColor(user_id) {
  const result = await db.query("SELECT color FROM users WHERE id=$1",
  [user_id]
  );
  if(result.rows[0]) return result.rows[0].color;
  return null;
}

async function usersInfo() {
  const result = await db.query("SELECT * FROM users");
  return result.rows;
}

app.get("/", async (req, res) => {
  const users = await usersInfo();

  if (users.length === 0) {
    return res.render("new.ejs");
  }

  if (!req.session.userId) {
    req.session.userId = users[0].id;
  }

  const countries = await getVisitedCountries(req.session.userId);
  const color = await reqColor(req.session.userId);

  res.render("index.ejs", {
    countries,
    total: countries.length,
    users,
    color,
    error: ""
  });
});



app.post("/add", async (req, res) => {
  const input = req.body["country"];

  try {
    const result = await db.query(
      "SELECT id FROM countries WHERE LOWER(country) ~* ('\\y' || $1)",
      [input.toLowerCase()]
    );

    const countries = await getVisitedCountries(req.session.userId);
    if(result.rows.length == 0) {
      return res.render("index.ejs", {
        countries,
        total: countries.length,
        users: await usersInfo(),
        color: await reqColor(req.session.userId),
        error: "Invalid country name"
      });
    }

    const country_id = result.rows[0].id;
    try {
      await db.query(
        "INSERT INTO visited_countries VALUES ($1,$2)",
        [country_id,req.session.userId]
      );
      res.redirect("/");
    } catch (err) {
      console.log(err);
      const countries = await getVisitedCountries(req.session.userId);
      res.render("index.ejs", {
        countries,
        total: countries.length,
        users: await usersInfo(),
        color: await reqColor(req.session.userId),
        error: "Given country is already marked"
      });
    }
  }
  catch(err) {
    console.error("Database error: ",err);
    res.status(500).send("Database error");
  }
});


app.post("/user", (req, res) => {
  if (req.body.add) {
    return res.render("new.ejs");
  }

  req.session.userId = req.body.user;
  res.redirect("/");
});


app.post("/new", async (req, res) => {
  //Hint: The RETURNING keyword can return the data that was inserted.
  //https://www.postgresql.org/docs/current/dml-returning.html
  const username = req.body.name;
  if(!username) {
    return res.render("new.ejs", {
      error: "Username can not be empty. Please enter a username"
    });
  }
  const color = req.body.color;
  if(!color) {
    return res.render("new.ejs", {
      error: "No color selected. Please select a color"
    });
  }
  try{
    await db.query("INSERT INTO users(name,color) VALUES ($1,$2)",
      [username,color]
    );
    const temp = await db.query("SELECT id FROM users WHERE name=$1",[username]);
    req.session.userId = temp.rows[0].id;
    res.redirect("/");
  }
  catch(err) {
    console.log(err);
    res.render("new.ejs", {
      error: "Username already exists. Please try something else"
    })
  }
});

app.listen(port, () => {
  console.log(`Server running`);
});