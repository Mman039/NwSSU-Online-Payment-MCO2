// Main application server. It serves the web pages, checks user sessions,
// saves purchases, connects Xendit, and handles staff and admin API requests.
require("dotenv").config({ path: require("node:path").resolve(__dirname, "../.env") });

const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const express = require("express");
const multer = require("multer");
const { Pool } = require("pg");
const { getProductsForRole, normalizeOrder } = require("./catalog");
const {
    createSessionToken,
    hashPassword,
    hashSessionToken,
    verifyPassword,
    verifyXenditWebhookToken
} = require("./security");

const app = express();
const projectRoot = path.resolve(__dirname, "..");
const sessionCookie = "nwssu_session";
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const uploadRoot = path.resolve(__dirname, "../uploads");
const allowedUploadTypes = new Set([
    "application/pdf",
    "image/jpeg",
    "image/png"
]);

const upload = multer({
    dest: uploadRoot,
    limits: { fileSize: 10 * 1024 * 1024, files: 5 },
    fileFilter: (_req, file, callback) => {
        callback(
            allowedUploadTypes.has(file.mimetype)
                ? null
                : new Error("Only PDF, JPG, and PNG files are accepted."),
            allowedUploadTypes.has(file.mimetype)
        );
    }
});

app.disable("x-powered-by");
app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "same-origin");
    next();
});

function asyncRoute(handler) {
    return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function parseCookies(header = "") {
    return Object.fromEntries(header.split(";").map((part) => {
        const separator = part.indexOf("=");
        if (separator < 0) return ["", ""];
        const key = part.slice(0, separator).trim();
        try {
            return [key, decodeURIComponent(part.slice(separator + 1).trim())];
        } catch {
            return [key, ""];
        }
    }));
}

function setSessionCookie(res, token) {
    const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
    res.setHeader(
        "Set-Cookie",
        `${sessionCookie}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=28800${secure}`
    );
}

function normalizeRole(role) {
    if (role === "admin" || role === "staff") return "cashier";
    if (role === "admin2") return "asbao";
    return role;
}

function clearSessionCookie(res) {
    const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
    res.setHeader(
        "Set-Cookie",
        `${sessionCookie}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`
    );
}

function requireJsonAndSameOrigin(req, res, next) {
    if (!req.is("application/json")) {
        return res.status(415).json({ error: "This endpoint requires a JSON request." });
    }

    const origin = req.get("origin");
    if (origin) {
        try {
            if (new URL(origin).host !== req.get("host")) {
                return res.status(403).json({ error: "Cross-origin requests are not allowed." });
            }
        } catch {
            return res.status(403).json({ error: "Invalid request origin." });
        }
    }

    next();
}

async function findSessionUser(req, res) {
    const token = parseCookies(req.headers.cookie)[sessionCookie];
    if (!token) return null;

    const tokenHash = hashSessionToken(token);
    const result = await pool.query(
        `SELECT u.user_id AS id, u.username, u.role
         FROM sessions s
         JOIN user_account u ON u.user_id = s.user_id
         WHERE s.token_hash = $1 AND s.expires_at > NOW()`,
        [tokenHash]
    );

    if (!result.rowCount) {
        clearSessionCookie(res);
        return null;
    }

    const row = result.rows[0];
    return {
        user: { ...row, role: normalizeRole(row.role) },
        tokenHash
    };
}

const authenticate = asyncRoute(async (req, res, next) => {
    const session = await findSessionUser(req, res);
    if (!session) return res.status(401).json({ error: "Please sign in to continue." });
    req.user = session.user;
    req.sessionTokenHash = session.tokenHash;
    next();
});

function allowRoles(...roles) {
    return (req, res, next) => {
        if (!roles.includes(req.user.role)) {
            return res.status(403).json({ error: "You do not have permission to perform this action." });
        }
        next();
    };
}

function readStudentFields(body) {
    const studentNo = typeof body?.studentNo === "string" ? body.studentNo.trim() : "";
    const fullName = typeof body?.fullName === "string" ? body.fullName.trim() : "";
    const courseProgram = typeof body?.courseProgram === "string"
        ? body.courseProgram.trim()
        : "";
    const email = typeof body?.email === "string" ? body.email.trim() : "";
    const address = typeof body?.address === "string" ? body.address.trim() : "";
    const contactNo = typeof body?.contactNo === "string" ? body.contactNo.trim() : "";
    const yearLevel = Number(body?.yearLevel);
    if (!studentNo || studentNo.length > 20 || !fullName || fullName.length > 100 ||
        !courseProgram || courseProgram.length > 100 ||
        !Number.isInteger(yearLevel) || yearLevel < 1 || yearLevel > 8 ||
        email.length > 254 || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
        address.length > 1000 || contactNo.length > 20) {
        return null;
    }
    return {
        studentNo, fullName, courseProgram, yearLevel,
        email: email || null, address: address || null, contactNo: contactNo || null
    };
}

function csvCell(value) {
    const text = value == null ? "" : String(value);
    const safeText = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safeText.replace(/"/g, '""')}"`;
}

function displayStatus(status) {
    if (status === "paid") return "Fully Paid";
    return "Unpaid";
}

function getXenditTestKey() {
    const secretKey = process.env.XENDIT_SECRET_KEY;
    return secretKey?.startsWith("xnd_") && !secretKey.includes("production")
        ? secretKey
        : null;
}

const transactionSelect = `
    SELECT p.purchase_ref AS "transactionId",
           COALESCE(student.full_name, u.username) AS username,
           student.student_no AS "studentNo",
           student.course_program AS "courseProgram",
           student.year_level AS "yearLevel",
           u.role,
           p.purchase_status AS status,
           pay.payment_method AS "paymentMethod",
           ROUND(p.total_amount * 100)::BIGINT AS "totalCents",
           p.purchase_date AS date,
           pay.payment_date AS "paidAt",
           pay.or_no AS "orNo",
           receipt.receipt_no AS "receiptNo",
           COALESCE(
               json_agg(
                   json_build_object(
                       'id', catalog.product_code,
                       'itemId', line.purchase_item_id,
                       'name', catalog.item_name,
                       'priceCents', ROUND(line.unit_price * 100)::BIGINT,
                       'quantity', line.quantity,
                       'claimOffice', office.office_name,
                       'claimStatus', CASE
                           WHEN catalog.is_claimable THEN COALESCE(claim.claim_status, 'unclaimed')
                           ELSE 'not_required'
                       END,
                       'claimedAt', claim.claim_date
                   ) ORDER BY line.purchase_item_id
               ) FILTER (WHERE line.purchase_item_id IS NOT NULL),
               '[]'::json
           ) AS items
    FROM purchase p
    JOIN user_account u ON u.user_id = p.user_id
    LEFT JOIN student ON student.student_id = p.student_id
    LEFT JOIN payment pay ON pay.purchase_id = p.purchase_id
    LEFT JOIN digital_receipt receipt ON receipt.payment_id = pay.payment_id
    LEFT JOIN purchase_item line ON line.purchase_id = p.purchase_id
    LEFT JOIN item catalog ON catalog.item_id = line.item_id
    LEFT JOIN office ON office.office_id = catalog.office_id
    LEFT JOIN claim ON claim.purchase_item_id = line.purchase_item_id
`;

function serializeTransaction(row) {
    return {
        transactionId: row.orNo || row.transactionId,
        purchaseRef: row.transactionId,
        orNo: row.orNo,
        username: row.username,
        studentNo: row.studentNo,
        courseProgram: row.courseProgram,
        yearLevel: row.yearLevel,
        role: row.role,
        date: row.date,
        paidAt: row.paidAt,
        orNo: row.orNo,
        receiptNo: row.receiptNo,
        paymentMethod: row.paymentMethod,
        status: displayStatus(row.status),
        statusCode: row.status,
        total: row.totalCents / 100,
        totalCents: row.totalCents,
        items: row.items.map((item) => ({
            ...item,
            price: item.priceCents / 100
        }))
    };
}

async function loadTransaction(transactionId, user) {
    const conditions = user.role === "student"
        ? "WHERE (p.purchase_ref = $1 OR pay.or_no = $1) AND p.user_id = $2"
        : "WHERE (p.purchase_ref = $1 OR pay.or_no = $1)";
    const parameters = user.role === "student"
        ? [transactionId, user.id]
        : [transactionId];
    const result = await pool.query(
        `${transactionSelect}
         ${conditions}
         GROUP BY p.purchase_id, u.user_id, student.student_id,
                  pay.payment_id, receipt.receipt_id`,
        parameters
    );
    return result.rows[0] ? serializeTransaction(result.rows[0]) : null;
}

async function markPaymentPaid(client, invoiceId, transactionId) {
    // Only confirmed payments reach this function. Updating the payment,
    // purchase, and receipt together keeps the saved records in sync.
    const updated = await client.query(
        `UPDATE payment
         SET payment_status = 'paid',
             payment_date = COALESCE(payment_date, NOW()),
             or_no = COALESCE(or_no, 'OR-' || payment_id::TEXT)
         WHERE payment_status = 'pending'
           AND (($1::text IS NOT NULL AND xendit_invoice_id = $1)
             OR ($2::text IS NOT NULL AND transaction_ref = $2))
         RETURNING payment_id, purchase_id`,
        [invoiceId || null, transactionId || null]
    );

    for (const payment of updated.rows) {
        await client.query(
            "UPDATE purchase SET purchase_status = 'paid' WHERE purchase_id = $1",
            [payment.purchase_id]
        );
        await client.query(
            `UPDATE student_assessment
             SET status = 'paid'
             WHERE assessment_id = (
                 SELECT assessment_id FROM purchase WHERE purchase_id = $1
             )`,
            [payment.purchase_id]
        );
        const receipt = await client.query(
            `INSERT INTO digital_receipt (payment_id, office_id, receipt_no, receipt_status)
             SELECT $1::BIGINT, office_id, 'RCPT-' || ($1::BIGINT)::TEXT, 'issued'
             FROM office
             WHERE office_name = 'Cashier'
             ON CONFLICT (payment_id) DO NOTHING
             RETURNING receipt_id`,
            [payment.payment_id]
        );
        if (receipt.rowCount) {
            await client.query(
                `INSERT INTO receipt_item (receipt_id, purchase_item_id)
                 SELECT $1, purchase_item_id
                 FROM purchase_item
                 WHERE purchase_id = $2
                 ON CONFLICT (purchase_item_id) DO NOTHING`,
                [receipt.rows[0].receipt_id, payment.purchase_id]
            );
        }
        await client.query(
            `INSERT INTO notifications
                (recipient_id, kind, title, message, related_id)
             SELECT cashier.user_id, 'transaction', 'New Student Payment',
                    COALESCE(student.full_name, purchase_account.username) || ' made a payment.',
                    'OR-' || $1::TEXT
             FROM purchase p
             JOIN user_account purchase_account ON purchase_account.user_id = p.user_id
             JOIN user_account cashier ON cashier.role = 'cashier'
             LEFT JOIN student ON student.student_id = p.student_id
             WHERE p.purchase_id = $2`,
            [payment.payment_id, payment.purchase_id]
        );
    }

    return updated.rowCount > 0;
}

async function markPaymentFailed(transactionId) {
    await pool.query(
        `WITH failed AS (
             UPDATE payment
             SET payment_status = 'failed'
             WHERE transaction_ref = $1 AND payment_status = 'pending'
             RETURNING purchase_id
         )
         UPDATE purchase
         SET purchase_status = 'failed'
         WHERE purchase_id IN (SELECT purchase_id FROM failed)`,
        [transactionId]
    );
}

async function synchronizeCatalog() {
    const productsByCode = new Map();
    for (const product of [
        ...getProductsForRole("student"),
        ...getProductsForRole("staff")
    ]) {
        productsByCode.set(product.id, product);
    }

    for (const product of productsByCode.values()) {
        let officeId = null;
        if (product.claimOffice) {
            const office = await pool.query(
                `INSERT INTO office (office_name)
                 VALUES ($1)
                 ON CONFLICT (office_name) DO UPDATE SET office_name = EXCLUDED.office_name
                 RETURNING office_id`,
                [product.claimOffice]
            );
            officeId = office.rows[0].office_id;
        }
        await pool.query(
            `INSERT INTO item (product_code, item_name, unit_price, office_id)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (product_code) DO UPDATE
             SET item_name = EXCLUDED.item_name,
                 unit_price = EXCLUDED.unit_price,
                 office_id = EXCLUDED.office_id`,
            [product.id, product.name, product.priceCents / 100, officeId]
        );
    }
}

app.post(
    // XENDIT WEBHOOK
    // This route receives payment events from Xendit. It verifies the private
    // callback token and marks an order paid only for a trusted, successful event.
    "/api/xendit/webhook",
    express.raw({ type: "application/json", limit: "100kb" }),
    asyncRoute(async (req, res) => {
        // Check the private callback token before trusting or saving the event.
        const webhookToken = process.env.XENDIT_WEBHOOK_TOKEN;
        if (!webhookToken) return res.status(503).send("Webhook verification is not configured.");

        if (!verifyXenditWebhookToken(req.get("x-callback-token"), webhookToken)) {
            return res.status(400).send("Invalid webhook token.");
        }

        let event;
        try {
            event = JSON.parse(req.body.toString("utf8"));
        } catch {
            return res.status(400).send("Invalid webhook body.");
        }

        const eventId = event?.id;
        const eventType = event?.status;
        if (typeof eventId !== "string" || typeof eventType !== "string") {
            return res.status(400).send("Invalid webhook event.");
        }

        const client = await pool.connect();
        try {
            await client.query("BEGIN");
            // Xendit may retry callbacks. The unique event ID makes each one
            // update a payment only once, even if the same callback is sent again.
            const inserted = await client.query(
                `INSERT INTO webhook_events (event_id, event_type)
                 VALUES ($1, $2)
                 ON CONFLICT (event_id) DO NOTHING`,
                [eventId, eventType]
            );

            if (inserted.rowCount && eventType === "PAID") {
                const invoiceId = event.id;
                const transactionId = event.external_id;
                if (typeof transactionId === "string" || typeof invoiceId === "string") {
                    await markPaymentPaid(client, invoiceId, transactionId);
                }
            }

            await client.query("COMMIT");
            return res.status(200).json({ received: true });
        } catch (error) {
            await client.query("ROLLBACK");
            throw error;
        } finally {
            client.release();
        }
    })
);

app.use(express.json({ limit: "20kb" }));
app.use("/api", (req, res, next) => {
    if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method) &&
        req.path !== "/auth/logout" &&
        req.path !== "/auth/login" &&
        req.path !== "/budget-requests" &&
        req.path !== "/cash-advances") {
        return requireJsonAndSameOrigin(req, res, next);
    }
    next();
});

app.post("/api/auth/login", requireJsonAndSameOrigin, asyncRoute(async (req, res) => {
    const identifier = typeof req.body?.username === "string"
        ? req.body.username.trim()
        : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    const result = await pool.query(
        `SELECT account.user_id AS id, account.username, account.role,
                account.password, account.account_status
         FROM user_account account
         LEFT JOIN student ON student.user_id = account.user_id
         LEFT JOIN administrator ON administrator.user_id = account.user_id
         WHERE LOWER(account.username) = LOWER($1)
            OR LOWER(student.student_no) = LOWER($1)
            OR LOWER(administrator.employee_no) = LOWER($1)
         ORDER BY CASE
             WHEN LOWER(account.username) = LOWER($1) THEN 0
             WHEN LOWER(student.student_no) = LOWER($1) THEN 1
             ELSE 2
         END
         LIMIT 2`,
        [identifier]
    );
    const user = result.rows.length === 1 ? result.rows[0] : null;
    if (!user || user.account_status !== "active" ||
        !(await verifyPassword(password, user.password))) {
        return res.status(401).json({ error: "Invalid username or password." });
    }

    const token = createSessionToken();
    await pool.query(
        `INSERT INTO sessions (token_hash, user_id, expires_at)
         VALUES ($1, $2, NOW() + INTERVAL '8 hours')`,
        [hashSessionToken(token), user.id]
    );
    setSessionCookie(res, token);
    return res.json({
        user: { username: user.username, role: normalizeRole(user.role) }
    });
}));

app.get("/api/auth/me", authenticate, (req, res) => {
    res.json({ user: { username: req.user.username, role: req.user.role } });
});

app.get("/api/students/me", authenticate, allowRoles("student"), asyncRoute(async (req, res) => {
    const result = await pool.query(
        `SELECT student_id AS id, student_no AS "studentNo", full_name AS "fullName",
                email, address, contact_no AS "contactNo",
                course_program AS "courseProgram", year_level AS "yearLevel",
                department.department_name AS department,
                program.program_name AS "programName"
         FROM student
         LEFT JOIN program ON program.program_id = student.program_id
             OR (student.program_id IS NULL AND (
                 LOWER(BTRIM(program.program_code)) = LOWER(BTRIM(student.course_program))
                 OR LOWER(BTRIM(program.program_name)) = LOWER(BTRIM(student.course_program))
             ))
         LEFT JOIN department ON department.department_id =
             COALESCE(student.department_id, program.department_id)
         WHERE student.user_id = $1`,
        [req.user.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: "Student profile not found." });
    return res.json({ student: result.rows[0] });
}));

app.patch("/api/students/me", authenticate, allowRoles("student"), (req, res) => {
    return res.status(403).json({ error: "Students cannot update their contact information." });
});

app.get("/api/students", authenticate, allowRoles("cashier"), asyncRoute(async (req, res) => {
    const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 100) : "";
    const result = await pool.query(
        `SELECT student.student_id AS id, student.student_no AS "studentNo",
                student.full_name AS "fullName", student.email, student.address,
                student.contact_no AS "contactNo", student.course_program AS "courseProgram",
                student.year_level AS "yearLevel", account.username,
                COALESCE(student.program_id, program.program_id) AS "programId",
                COALESCE(student.department_id, program.department_id) AS "departmentId",
                program.program_code AS "programCode",
                program.program_name AS "programName",
                department.department_code AS "departmentCode",
                department.department_name AS department
         FROM student
         JOIN user_account account ON account.user_id = student.user_id
         LEFT JOIN program ON program.program_id = student.program_id
             OR (student.program_id IS NULL AND (
                 LOWER(BTRIM(program.program_code)) = LOWER(BTRIM(student.course_program))
                 OR LOWER(BTRIM(program.program_name)) = LOWER(BTRIM(student.course_program))
             ))
         LEFT JOIN department ON department.department_id =
             COALESCE(student.department_id, program.department_id)
         WHERE account.role = 'student'
           AND account.account_status = 'active'
           AND (
                $1 = ''
                OR student.full_name ILIKE '%' || $1 || '%'
                OR student.student_no ILIKE '%' || $1 || '%'
                OR student.course_program ILIKE '%' || $1 || '%'
                OR account.username ILIKE '%' || $1 || '%'
           )
         ORDER BY student.full_name
         LIMIT 500`,
        [search]
    );
    return res.json({ students: result.rows });
}));

app.post("/api/students", authenticate, allowRoles("cashier"), requireJsonAndSameOrigin, asyncRoute(async (req, res) => {
    const fields = readStudentFields(req.body);
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!fields || password.length < 12) {
        return res.status(400).json({
            error: "Provide a student number, name, program, valid year level, and a password of at least 12 characters."
        });
    }
    const username = `student-${fields.studentNo.toLowerCase()}`;
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const identifierCollision = await client.query(
            `SELECT
                EXISTS (
                    SELECT 1 FROM administrator
                    WHERE LOWER(employee_no) = LOWER($1)
                )
                OR EXISTS (
                    SELECT 1 FROM user_account
                    WHERE LOWER(username) = LOWER($1)
                ) AS collision`,
            [fields.studentNo]
        );
        if (identifierCollision.rows[0].collision) {
            throw new Error("That student ID is already used as an account or employee ID.");
        }
        const account = await client.query(
            `INSERT INTO user_account (username, password, role)
             VALUES ($1, $2, 'student')
             RETURNING user_id`,
            [username, await hashPassword(password)]
        );
        const student = await client.query(
            `INSERT INTO student
                (user_id, student_no, full_name, email, address, contact_no, course_program, year_level)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
             RETURNING student_id AS id`,
            [
                account.rows[0].user_id, fields.studentNo, fields.fullName,
                fields.email, fields.address, fields.contactNo,
                fields.courseProgram, fields.yearLevel
            ]
        );
        await client.query("COMMIT");
        return res.status(201).json({ id: student.rows[0].id, username });
    } catch (error) {
        await client.query("ROLLBACK");
        if (error.code === "23505" || error.message === "That student ID is already used as an account or employee ID.") {
            return res.status(409).json({ error: "That student number or account already exists." });
        }
        throw error;
    } finally {
        client.release();
    }
}));

app.put("/api/students/:studentId", authenticate, allowRoles("cashier"), requireJsonAndSameOrigin, asyncRoute(async (req, res) => {
    const fields = readStudentFields(req.body);
    if (!fields || !/^\d+$/.test(req.params.studentId)) {
        return res.status(400).json({ error: "Provide a valid student profile." });
    }
    const identifierCollision = await pool.query(
        `SELECT
            EXISTS (
                SELECT 1 FROM student other
                WHERE LOWER(other.student_no) = LOWER($1)
                  AND other.student_id <> $2
            )
            OR EXISTS (
                SELECT 1 FROM administrator
                WHERE LOWER(employee_no) = LOWER($1)
            )
            OR EXISTS (
                SELECT 1 FROM user_account account
                WHERE LOWER(account.username) = LOWER($1)
                  AND account.user_id <> (
                      SELECT user_id FROM student WHERE student_id = $2
                  )
            ) AS collision`,
        [fields.studentNo, req.params.studentId]
    );
    if (identifierCollision.rows[0].collision) {
        return res.status(409).json({ error: "That student ID is already used by another account." });
    }
    const result = await pool.query(
        `UPDATE student
         SET student_no = $1, full_name = $2, email = $3, address = $4,
             contact_no = $5, course_program = $6, year_level = $7
         WHERE student_id = $8
         RETURNING student_id`,
        [
            fields.studentNo, fields.fullName, fields.email, fields.address,
            fields.contactNo, fields.courseProgram, fields.yearLevel,
            req.params.studentId
        ]
    );
    if (!result.rowCount) return res.status(404).json({ error: "Student profile not found." });
    return res.json({ success: true });
}));

app.delete("/api/students/:studentId", authenticate, allowRoles("cashier"), requireJsonAndSameOrigin, asyncRoute(async (req, res) => {
    if (!/^\d+$/.test(req.params.studentId)) {
        return res.status(400).json({ error: "Student account ID is invalid." });
    }

    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const student = await client.query(
            `SELECT student.student_id, student.user_id
             FROM student
             JOIN user_account account ON account.user_id = student.user_id
             WHERE student.student_id = $1 AND account.role = 'student'
             FOR UPDATE OF student, account`,
            [req.params.studentId]
        );
        if (!student.rowCount) {
            await client.query("ROLLBACK");
            return res.status(404).json({ error: "Student account not found." });
        }

        const record = student.rows[0];
        const history = await client.query(
            `SELECT EXISTS (
                 SELECT 1 FROM purchase
                 WHERE user_id = $1 OR student_id = $2
             ) AS has_history`,
            [record.user_id, record.student_id]
        );
        if (history.rows[0].has_history) {
            await client.query("ROLLBACK");
            return res.status(409).json({
                error: "This account has payment records and cannot be permanently deleted, so its financial history is preserved."
            });
        }

        await client.query(
            "DELETE FROM user_account WHERE user_id = $1 AND role = 'student'",
            [record.user_id]
        );
        await client.query("COMMIT");
        return res.json({ success: true });
    } catch (error) {
        await client.query("ROLLBACK");
        if (error.code === "23503") {
            return res.status(409).json({
                error: "This account is linked to other financial records and cannot be permanently deleted."
            });
        }
        throw error;
    } finally {
        client.release();
    }
}));

app.get("/api/employees", authenticate, allowRoles("cashier"), asyncRoute(async (req, res) => {
    const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 100) : "";
    const result = await pool.query(
        `SELECT account.user_id AS id, account.username, account.role,
                administrator.full_name AS "fullName",
                administrator.employee_no AS "employeeNo",
                administrator.position
         FROM user_account account
         JOIN administrator ON administrator.user_id = account.user_id
         WHERE account.role = 'staff'
           AND account.account_status = 'active'
           AND (
                $1 = ''
                OR administrator.full_name ILIKE '%' || $1 || '%'
                OR administrator.employee_no ILIKE '%' || $1 || '%'
                OR account.username ILIKE '%' || $1 || '%'
           )
         ORDER BY administrator.employee_no`,
        [search]
    );
    return res.json({ employees: result.rows });
}));

app.put("/api/employees/:userId", authenticate, allowRoles("cashier"), requireJsonAndSameOrigin, asyncRoute(async (req, res) => {
    const employeeNo = typeof req.body?.employeeNo === "string"
        ? req.body.employeeNo.trim()
        : "";
    if (!/^\d+$/.test(req.params.userId) || !employeeNo || employeeNo.length > 30) {
        return res.status(400).json({ error: "Enter a valid employee ID." });
    }
    try {
        const identifierCollision = await pool.query(
            `SELECT
                EXISTS (
                    SELECT 1 FROM student
                    WHERE LOWER(student_no) = LOWER($1)
                )
                OR EXISTS (
                    SELECT 1 FROM user_account
                    WHERE LOWER(username) = LOWER($1) AND user_id <> $2
                ) AS collision`,
            [employeeNo, req.params.userId]
        );
        if (identifierCollision.rows[0].collision) {
            return res.status(409).json({ error: "That employee ID is already used by another account." });
        }
        const result = await pool.query(
            `UPDATE administrator
             SET employee_no = $1
             WHERE user_id = $2
               AND EXISTS (
                   SELECT 1 FROM user_account
                   WHERE user_id = $2 AND role IN ('staff', 'admin', 'admin2')
               )
             RETURNING user_id`,
            [employeeNo, req.params.userId]
        );
        if (!result.rowCount) return res.status(404).json({ error: "Employee account not found." });
        return res.json({ success: true });
    } catch (error) {
        if (error.code === "23505") {
            return res.status(409).json({ error: "That employee ID is already assigned." });
        }
        throw error;
    }
}));

app.get("/api/academic-terms", authenticate, allowRoles("cashier"), asyncRoute(async (_req, res) => {
    const result = await pool.query(
        `SELECT academic_term_id AS id, academic_year AS "academicYear", semester
         FROM academic_term
         ORDER BY academic_year DESC, academic_term_id DESC`
    );
    return res.json({ terms: result.rows });
}));

app.post("/api/academic-terms", authenticate, allowRoles("cashier"), requireJsonAndSameOrigin, asyncRoute(async (req, res) => {
    const academicYear = typeof req.body?.academicYear === "string"
        ? req.body.academicYear.trim()
        : "";
    const semester = typeof req.body?.semester === "string" ? req.body.semester.trim() : "";
    if (!/^\d{4}-\d{4}$/.test(academicYear) ||
        !["1st Semester", "2nd Semester", "Summer"].includes(semester)) {
        return res.status(400).json({ error: "Enter an academic year such as 2026-2027 and a valid semester." });
    }
    try {
        const result = await pool.query(
            `INSERT INTO academic_term (academic_year, semester)
             VALUES ($1, $2)
             RETURNING academic_term_id AS id, academic_year AS "academicYear", semester`,
            [academicYear, semester]
        );
        return res.status(201).json({ term: result.rows[0] });
    } catch (error) {
        if (error.code === "23505") {
            return res.status(409).json({ error: "That academic term already exists." });
        }
        throw error;
    }
}));

app.get("/api/academic/options", authenticate, allowRoles("cashier"), asyncRoute(async (_req, res) => {
    const [departments, programs] = await Promise.all([
        pool.query(`SELECT department_id AS id, department_code AS code, department_name AS name
                    FROM department ORDER BY department_name`),
        pool.query(`SELECT program_id AS id, department_id AS "departmentId",
                           program_code AS code, program_name AS name
                    FROM program ORDER BY program_name`)
    ]);
    return res.json({ departments: departments.rows, programs: programs.rows });
}));

app.get("/api/subjects", authenticate, allowRoles("cashier", "student"), asyncRoute(async (req, res) => {
    const semester = typeof req.query.semester === "string" ? req.query.semester : "";
    if (!["1st Semester", "2nd Semester"].includes(semester)) {
        return res.status(400).json({ error: "Select a valid semester." });
    }

    let programId;
    let yearLevel;
    if (req.user.role === "student") {
        const student = await pool.query(
            `SELECT COALESCE(student.program_id, program.program_id) AS program_id,
                    student.year_level
             FROM student
             LEFT JOIN program ON program.program_id = student.program_id
                 OR (student.program_id IS NULL AND (
                     LOWER(BTRIM(program.program_code)) = LOWER(BTRIM(student.course_program))
                     OR LOWER(BTRIM(program.program_name)) = LOWER(BTRIM(student.course_program))
                 ))
             WHERE student.user_id = $1`,
            [req.user.id]
        );
        if (!student.rowCount || !student.rows[0].program_id ||
            !student.rows[0].year_level) {
            return res.status(404).json({
                error: "Your program or year level is not linked to an available curriculum. Please contact the Cashier."
            });
        }
        programId = Number(student.rows[0].program_id);
        yearLevel = Number(student.rows[0].year_level);
    } else {
        programId = Number(req.query.programId);
        yearLevel = Number(req.query.yearLevel);
        if (!Number.isInteger(programId) || programId < 1 ||
            !Number.isInteger(yearLevel) || yearLevel < 1 || yearLevel > 4) {
            return res.status(400).json({ error: "Select a program and year level." });
        }
    }
    const result = await pool.query(
        `SELECT subject_id AS id, subject_code AS code, subject_title AS title,
                units
         FROM subject
         WHERE program_id = $1 AND year_level = $2 AND semester = $3
         ORDER BY subject_title`,
        [programId, yearLevel, semester]
    );
    const configuration = await pool.query(
        `SELECT subject_ids AS "subjectIds", booklet_count AS "bookletCount"
         FROM booklet_configuration
         WHERE program_id = $1 AND year_level = $2 AND semester = $3`,
        [programId, yearLevel, semester]
    );
    const configuredSubjects = configuration.rows[0]?.subjectIds;
    const subjects = configuredSubjects
        ? result.rows.filter((subject) =>
            configuredSubjects.some((id) => String(id) === String(subject.id))
        )
        : result.rows;
    return res.json({
        subjects,
        bookletCount: configuration.rows[0]?.bookletCount ?? subjects.length,
        configured: configuration.rowCount > 0
    });
}));

app.get("/api/booklet-configurations", authenticate, allowRoles("cashier"), asyncRoute(async (_req, res) => {
    const result = await pool.query(
        `SELECT config.program_id AS "programId",
                config.year_level AS "yearLevel",
                config.semester,
                config.subject_ids AS "subjectIds",
                cardinality(config.subject_ids)::int AS "subjectCount",
                config.booklet_count AS "bookletCount",
                program.program_name AS "programName",
                department.department_code AS "departmentCode"
         FROM booklet_configuration config
         JOIN program ON program.program_id = config.program_id
         JOIN department ON department.department_id = program.department_id
         ORDER BY department.department_code, program.program_name,
                  config.year_level, config.semester`
    );
    return res.json({ configurations: result.rows });
}));

app.put("/api/booklet-configurations", authenticate, allowRoles("cashier"), requireJsonAndSameOrigin, asyncRoute(async (req, res) => {
    const programId = Number(req.body?.programId);
    const yearLevel = Number(req.body?.yearLevel);
    const semester = typeof req.body?.semester === "string" ? req.body.semester : "";
    const bookletCount = Number(req.body?.bookletCount);
    const rawSubjectIds = req.body?.subjectIds;
    if (!Number.isSafeInteger(programId) || programId < 1 ||
        !Number.isInteger(yearLevel) || yearLevel < 1 || yearLevel > 4 ||
        !["1st Semester", "2nd Semester"].includes(semester) ||
        !Number.isInteger(bookletCount) || bookletCount < 1 || bookletCount > 1000 ||
        !Array.isArray(rawSubjectIds) || rawSubjectIds.length === 0) {
        return res.status(400).json({ error: "Select a program, year, semester, subjects, and a valid booklet count." });
    }

    const subjectIds = rawSubjectIds.map(Number);
    if (subjectIds.some((id) => !Number.isSafeInteger(id) || id < 1) ||
        new Set(subjectIds).size !== subjectIds.length ||
        bookletCount > subjectIds.length) {
        return res.status(400).json({ error: "Booklet quantity must be between 1 and the number of selected subjects." });
    }
    const validSubjects = await pool.query(
        `SELECT subject_id
         FROM subject
         WHERE program_id = $1 AND year_level = $2 AND semester = $3
           AND subject_id = ANY($4::BIGINT[])`,
        [programId, yearLevel, semester, subjectIds]
    );
    if (validSubjects.rowCount !== subjectIds.length) {
        return res.status(400).json({ error: "One or more selected subjects do not match that program, year, and semester." });
    }

    const result = await pool.query(
        `INSERT INTO booklet_configuration
            (program_id, year_level, semester, subject_ids, booklet_count, updated_by)
         VALUES ($1, $2, $3, $4::BIGINT[], $5, $6)
         ON CONFLICT (program_id, year_level, semester)
         DO UPDATE SET subject_ids = EXCLUDED.subject_ids,
                       booklet_count = EXCLUDED.booklet_count,
                       updated_by = EXCLUDED.updated_by,
                       updated_at = NOW()
         RETURNING program_id AS "programId", year_level AS "yearLevel",
                   semester, subject_ids AS "subjectIds",
                   cardinality(subject_ids)::int AS "subjectCount",
                   booklet_count AS "bookletCount"`,
        [programId, yearLevel, semester, subjectIds, bookletCount, req.user.id]
    );
    return res.json({ configuration: result.rows[0] });
}));

app.get("/api/program-fees", authenticate, allowRoles("cashier"), asyncRoute(async (_req, res) => {
    const result = await pool.query(
        `SELECT fee.fee_id AS id, fee.academic_term_id AS "termId",
                term.academic_year AS "academicYear", term.semester,
                fee.course_program AS "courseProgram", fee.year_level AS "yearLevel",
                fee.fee_category AS category, fee.description,
                fee.amount_cents AS "amountCents"
         FROM program_fee fee
         JOIN academic_term term ON term.academic_term_id = fee.academic_term_id
         ORDER BY term.academic_year DESC, fee.course_program, fee.year_level, fee.fee_id`
    );
    return res.json({ fees: result.rows });
}));

app.post("/api/program-fees", authenticate, allowRoles("cashier"), requireJsonAndSameOrigin, asyncRoute(async (req, res) => {
    const termId = Number(req.body?.termId);
    const courseProgram = typeof req.body?.courseProgram === "string"
        ? req.body.courseProgram.trim()
        : "";
    const category = req.body?.category;
    const description = typeof req.body?.description === "string"
        ? req.body.description.trim()
        : "";
    const yearLevelRaw = req.body?.yearLevel;
    const yearLevel = yearLevelRaw === "" || yearLevelRaw == null ? null : Number(yearLevelRaw);
    const amountCents = Number(req.body?.amountCents);
    if (!Number.isSafeInteger(termId) || termId < 1 ||
        !courseProgram || courseProgram.length > 100 ||
        !["tuition", "miscellaneous", "laboratory", "other"].includes(category) ||
        !description || description.length > 150 ||
        (yearLevel !== null && (!Number.isInteger(yearLevel) || yearLevel < 1 || yearLevel > 8)) ||
        !Number.isSafeInteger(amountCents) || amountCents < 1 || amountCents > 100_000_000) {
        return res.status(400).json({ error: "Check the term, program, year level, fee type, description, and amount." });
    }
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const fee = await client.query(
            `INSERT INTO program_fee
                (academic_term_id, course_program, year_level, fee_category, description, amount_cents)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING fee_id`,
            [termId, courseProgram, yearLevel, category, description, amountCents]
        );
        const office = await client.query(
            "SELECT office_id FROM office WHERE office_name = 'Cashier'"
        );
        await client.query(
            `INSERT INTO item
                (product_code, item_name, unit_price, office_id, is_claimable)
             VALUES ($1, $2, $3, $4, FALSE)`,
            [
                `assessment-fee-${fee.rows[0].fee_id}`,
                description.slice(0, 100),
                amountCents / 100,
                office.rows[0].office_id
            ]
        );
        await client.query("COMMIT");
        return res.status(201).json({ id: fee.rows[0].fee_id });
    } catch (error) {
        await client.query("ROLLBACK");
        if (error.code === "23505") {
            return res.status(409).json({ error: "This fee already exists for that program and term." });
        }
        if (error.code === "23503") {
            return res.status(400).json({ error: "The selected academic term does not exist." });
        }
        throw error;
    } finally {
        client.release();
    }
}));

app.post("/api/assessments/generate", authenticate, allowRoles("cashier"), requireJsonAndSameOrigin, asyncRoute(async (req, res) => {
    const termId = Number(req.body?.termId);
    if (!Number.isSafeInteger(termId) || termId < 1) {
        return res.status(400).json({ error: "Select a valid academic term." });
    }
    const term = await pool.query(
        "SELECT academic_term_id FROM academic_term WHERE academic_term_id = $1",
        [termId]
    );
    if (!term.rowCount) return res.status(404).json({ error: "Academic term not found." });
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const matches = await client.query(
            `SELECT student.student_id, fee.fee_id, fee.fee_category,
                    fee.description, fee.amount_cents, catalog.item_id
             FROM student
             JOIN program_fee fee
               ON fee.academic_term_id = $1
              AND LOWER(BTRIM(fee.course_program)) = LOWER(BTRIM(student.course_program))
              AND (fee.year_level IS NULL OR fee.year_level = student.year_level)
             JOIN item catalog
               ON catalog.product_code = 'assessment-fee-' || fee.fee_id::TEXT
             WHERE student.year_level IS NOT NULL
             ORDER BY student.student_id, fee.fee_id
             FOR UPDATE OF student`,
            [termId]
        );
        const grouped = new Map();
        for (const row of matches.rows) {
            const group = grouped.get(row.student_id) || [];
            group.push(row);
            grouped.set(row.student_id, group);
        }
        let generated = 0;
        for (const [studentId, fees] of grouped) {
            const totalCents = fees.reduce((sum, fee) => sum + fee.amount_cents, 0);
            if (!Number.isSafeInteger(totalCents) || totalCents < 1) {
                throw new Error("An assessment total is invalid.");
            }
            const assessment = await client.query(
                `INSERT INTO student_assessment (student_id, academic_term_id, total_cents)
                 VALUES ($1, $2, $3)
                 ON CONFLICT (student_id, academic_term_id) DO NOTHING
                 RETURNING assessment_id`,
                [studentId, termId, totalCents]
            );
            if (!assessment.rowCount) continue;
            generated += 1;
            for (const fee of fees) {
                await client.query(
                    `INSERT INTO assessment_item
                        (assessment_id, item_id, fee_category, description, amount_cents)
                     VALUES ($1, $2, $3, $4, $5)`,
                    [
                        assessment.rows[0].assessment_id,
                        fee.item_id,
                        fee.fee_category,
                        fee.description,
                        fee.amount_cents
                    ]
                );
            }
        }
        await client.query("COMMIT");
        return res.json({ generated });
    } catch (error) {
        await client.query("ROLLBACK");
        if (error.code === "23503") {
            return res.status(404).json({ error: "Academic term not found." });
        }
        throw error;
    } finally {
        client.release();
    }
}));

app.get("/api/assessments/me", authenticate, allowRoles("student"), asyncRoute(async (req, res) => {
    const result = await pool.query(
        `SELECT assessment.assessment_id AS id, term.academic_year AS "academicYear",
                term.semester, assessment.total_cents AS "totalCents",
                assessment.status, assessment.created_at AS "createdAt",
                COALESCE(
                    json_agg(json_build_object(
                        'category', line.fee_category,
                        'description', line.description,
                        'amountCents', line.amount_cents
                    ) ORDER BY line.assessment_item_id)
                    FILTER (WHERE line.assessment_item_id IS NOT NULL),
                    '[]'::json
                ) AS items
         FROM student_assessment assessment
         JOIN student ON student.student_id = assessment.student_id
         JOIN academic_term term ON term.academic_term_id = assessment.academic_term_id
         LEFT JOIN assessment_item line ON line.assessment_id = assessment.assessment_id
         WHERE student.user_id = $1
         GROUP BY assessment.assessment_id, term.academic_term_id
         ORDER BY term.academic_year DESC, assessment.assessment_id DESC`,
        [req.user.id]
    );
    return res.json({ assessments: result.rows });
}));

app.get("/api/reports/transactions.csv", authenticate, allowRoles("cashier"), asyncRoute(async (_req, res) => {
    const result = await pool.query(
        `SELECT purchase.purchase_ref, student.student_no, student.full_name,
                student.course_program, purchase.purchase_status,
                purchase.total_amount, purchase.purchase_date,
                payment.or_no, payment.payment_date
         FROM purchase
         LEFT JOIN student ON student.student_id = purchase.student_id
         LEFT JOIN payment ON payment.purchase_id = purchase.purchase_id
         ORDER BY purchase.purchase_date DESC`
    );
    const rows = [
        ["Transaction ID", "Student ID", "Student Name", "Program", "Payment Status",
            "Amount PHP", "Purchase Date", "OR Number", "Paid Date"],
        ...result.rows.map((row) => [
            row.purchase_ref, row.student_no, row.full_name, row.course_program,
            row.purchase_status, row.total_amount, row.purchase_date, row.or_no, row.payment_date
        ])
    ];
    res.type("text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="transactions.csv"');
    return res.send(rows.map((row) => row.map(csvCell).join(",")).join("\r\n"));
}));

app.get("/api/reports/assessments.csv", authenticate, allowRoles("cashier"), asyncRoute(async (_req, res) => {
    const result = await pool.query(
        `SELECT student.student_no, student.full_name, student.course_program,
                student.year_level, term.academic_year, term.semester,
                assessment.total_cents, assessment.status, assessment.created_at
         FROM student_assessment assessment
         JOIN student ON student.student_id = assessment.student_id
         JOIN academic_term term ON term.academic_term_id = assessment.academic_term_id
         ORDER BY term.academic_year DESC, student.student_no`
    );
    const rows = [
        ["Student ID", "Student Name", "Program", "Year Level", "Academic Year",
            "Semester", "Amount PHP", "Status", "Created Date"],
        ...result.rows.map((row) => [
            row.student_no, row.full_name, row.course_program, row.year_level,
            row.academic_year, row.semester, (row.total_cents / 100).toFixed(2),
            row.status, row.created_at
        ])
    ];
    res.type("text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="assessments.csv"');
    return res.send(rows.map((row) => row.map(csvCell).join(",")).join("\r\n"));
}));

app.post("/api/auth/logout", requireJsonAndSameOrigin, authenticate, asyncRoute(async (req, res) => {
    await pool.query("DELETE FROM sessions WHERE token_hash = $1", [req.sessionTokenHash]);
    clearSessionCookie(res);
    return res.json({ success: true });
}));

// TRANSACTION API
// Students see only their own purchases. Staff and administrator roles receive
// the broader view allowed by their account. Receipt and claim details are
// loaded together so the browser receives one complete transaction object.
app.get("/api/transactions", authenticate, asyncRoute(async (req, res) => {
    const filter = req.user.role === "student" ? "WHERE p.user_id = $1" : "";
    const parameters = req.user.role === "student" ? [req.user.id] : [];
    const result = await pool.query(
        `${transactionSelect}
         ${filter}
         GROUP BY p.purchase_id, u.user_id, student.student_id,
                  pay.payment_id, receipt.receipt_id
         ORDER BY p.purchase_date DESC
         LIMIT 500`,
        parameters
    );
    return res.json({ transactions: result.rows.map(serializeTransaction) });
}));

app.get("/api/transactions/:transactionId", authenticate, asyncRoute(async (req, res) => {
    const transaction = await loadTransaction(req.params.transactionId, req.user);
    if (!transaction) return res.status(404).json({ error: "Transaction not found." });
    return res.json({ transaction });
}));

app.post(
    "/api/transactions/:transactionId/verify",
    authenticate,
    allowRoles("student", "staff", "admin", "admin2"),
    asyncRoute(async (req, res) => {
        const transaction = await loadTransaction(req.params.transactionId, req.user);
        if (!transaction) return res.status(404).json({ error: "Transaction not found." });
        if (transaction.statusCode !== "pending") return res.json({ transaction });

        const secretKey = getXenditTestKey();
        if (!secretKey) {
            return res.status(503).json({
                error: "Configure an Xendit test secret key (xnd_development_...) before verifying payments."
            });
        }

        const checkoutResult = await pool.query(
            "SELECT xendit_invoice_id FROM payment WHERE transaction_ref = $1",
            [transaction.transactionId]
        );
        const invoiceId = checkoutResult.rows[0]?.xendit_invoice_id;
        if (!invoiceId) return res.json({ transaction });

        let providerResponse;
        try {
            providerResponse = await fetch(
                `https://api.xendit.co/v2/invoices/${encodeURIComponent(invoiceId)}`,
                {
                    headers: {
                        Authorization: `Basic ${Buffer.from(`${secretKey}:`).toString("base64")}`,
                        Accept: "application/json"
                    }
                }
            );
        } catch (error) {
            console.error("Xendit invoice verification request failed:", error.message);
            return res.status(502).json({ error: "Unable to verify this payment with Xendit right now." });
        }
        if (!providerResponse.ok) {
            console.error("Xendit invoice verification failed with status", providerResponse.status);
            return res.status(502).json({ error: "Unable to verify this payment with Xendit right now." });
        }

        const providerBody = await providerResponse.json();
        const isPaid = providerBody?.status === "PAID";

        if (isPaid) {
            const client = await pool.connect();
            try {
                await client.query("BEGIN");
                await markPaymentPaid(client, invoiceId, transaction.transactionId);
                await client.query("COMMIT");
            } catch (error) {
                await client.query("ROLLBACK");
                throw error;
            } finally {
                client.release();
            }
        }

        const verified = await loadTransaction(req.params.transactionId, req.user);
        return res.json({ transaction: verified });
    })
);

app.post(
    // CHECKOUT SESSION
    // This route rebuilds the order from server-owned catalog values, creates
    // the database purchase, then asks Xendit to create a GCash-only invoice.
    "/api/checkout-sessions",
    authenticate,
    allowRoles("student", "staff"),
    asyncRoute(async (req, res) => {
        // Rebuild the order from the server catalog instead of trusting prices
        // from the browser; this prevents edited cart data changing the amount.
        let order;
        const assessmentId = req.body?.assessmentId == null
            ? null
            : Number(req.body.assessmentId);
        try {
            if (assessmentId !== null) {
                if (req.user.role !== "student" ||
                    !Number.isSafeInteger(assessmentId) || assessmentId < 1) {
                    throw new Error("Select a valid student assessment.");
                }
                const assessment = await pool.query(
                    `SELECT assessment.total_cents
                     FROM student_assessment assessment
                     JOIN student ON student.student_id = assessment.student_id
                     WHERE assessment.assessment_id = $1
                       AND student.user_id = $2
                       AND assessment.status = 'unpaid'`,
                    [assessmentId, req.user.id]
                );
                if (!assessment.rowCount) throw new Error("This assessment is not available for payment.");
                const feeItems = await pool.query(
                    `SELECT catalog.product_code, line.description, line.amount_cents,
                            office.office_name
                     FROM assessment_item line
                     JOIN item catalog ON catalog.item_id = line.item_id
                     LEFT JOIN office ON office.office_id = catalog.office_id
                     WHERE line.assessment_id = $1
                     ORDER BY line.assessment_item_id`,
                    [assessmentId]
                );
                if (!feeItems.rowCount) throw new Error("This assessment has no fee items.");
                const feeTotalCents = feeItems.rows.reduce(
                    (total, item) => total + item.amount_cents,
                    0
                );
                if (feeTotalCents !== Number(assessment.rows[0].total_cents)) {
                    throw new Error("The assessment total does not match its saved fee items.");
                }
                order = {
                    items: feeItems.rows.map((item) => ({
                        id: item.product_code,
                        name: item.description,
                        quantity: 1,
                        priceCents: item.amount_cents,
                        claimOffice: item.office_name
                    })),
                    totalCents: Number(assessment.rows[0].total_cents)
                };
            } else {
                const submittedItems = Array.isArray(req.body?.items) ? req.body.items : [];
                const booklets = submittedItems.filter((item) => item?.id === "test-booklet");
                if (req.user.role === "student" && booklets.length) {
                    const student = await pool.query(
                        `SELECT COALESCE(student.program_id, program.program_id) AS program_id,
                                student.year_level
                         FROM student
                         LEFT JOIN program ON program.program_id = student.program_id
                             OR (student.program_id IS NULL AND (
                                 LOWER(BTRIM(program.program_code)) = LOWER(BTRIM(student.course_program))
                                 OR LOWER(BTRIM(program.program_name)) = LOWER(BTRIM(student.course_program))
                             ))
                         WHERE student.user_id = $1`,
                        [req.user.id]
                    );
                    if (!student.rowCount || !student.rows[0].program_id ||
                        !student.rows[0].year_level) {
                        throw new Error("Your program or year level is not linked to an available curriculum. Please contact the Cashier.");
                    }

                    for (const booklet of booklets) {
                        const semester = booklet.semester;
                        if (!["1st Semester", "2nd Semester"].includes(semester)) {
                            throw new Error("Select the semester for your booklet order.");
                        }
                        const bookletSetup = await pool.query(
                            `SELECT
                                 (SELECT COUNT(*)::int FROM subject
                                  WHERE program_id = $1 AND year_level = $2 AND semester = $3) AS subject_count,
                                 (SELECT booklet_count FROM booklet_configuration
                                  WHERE program_id = $1 AND year_level = $2 AND semester = $3) AS booklet_count`,
                            [
                                student.rows[0].program_id,
                                student.rows[0].year_level,
                                semester
                            ]
                        );
                        const expectedBooklets = Number(
                            bookletSetup.rows[0].booklet_count ??
                            bookletSetup.rows[0].subject_count
                        );
                        if (bookletSetup.rows[0].subject_count < 1 ||
                            booklet.quantity !== expectedBooklets) {
                            throw new Error("Booklet quantity must match the Cashier's booklet setup for your program, year level, and semester.");
                        }
                    }
                }
                order = normalizeOrder(req.user.role, req.body?.items);
                const products = await pool.query(
                    `SELECT item.product_code, item.item_name,
                            ROUND(item.unit_price * 100)::INTEGER AS price_cents,
                            office.office_name
                     FROM item
                     LEFT JOIN office ON office.office_id = item.office_id
                     WHERE item.product_code = ANY($1::VARCHAR[])
                       AND item.is_available = TRUE`,
                    [order.items.map((item) => item.id)]
                );
                const productsByCode = new Map(
                    products.rows.map((product) => [product.product_code, product])
                );
                order.items = order.items.map((item) => {
                    const product = productsByCode.get(item.id);
                    if (!product) throw new Error(`${item.name} is no longer available.`);
                    return {
                        ...item,
                        name: product.item_name,
                        priceCents: product.price_cents,
                        claimOffice: product.office_name
                    };
                });
                order.totalCents = order.items.reduce(
                    (total, item) => total + item.priceCents * item.quantity,
                    0
                );
            }
            if (!Number.isSafeInteger(order.totalCents) || order.totalCents < 1) {
                throw new Error("The order total is invalid.");
            }
        } catch (error) {
            return res.status(400).json({ error: error.message });
        }

        const secretKey = getXenditTestKey();
        if (!secretKey || !process.env.XENDIT_WEBHOOK_TOKEN) {
            return res.status(503).json({
                error: "Configure Xendit test credentials and a webhook verification token before starting checkout."
            });
        }

        const transactionId = `NW-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
        const client = await pool.connect();
        try {
            await client.query("BEGIN");
            const student = req.user.role === "student"
                ? await client.query(
                    "SELECT student_id FROM student WHERE user_id = $1",
                    [req.user.id]
                )
                : null;
            if (req.user.role === "student" && !student.rowCount) {
                throw new Error("Your student profile is not configured.");
            }
            if (assessmentId !== null) {
                const lockedAssessment = await client.query(
                    `SELECT assessment.assessment_id
                     FROM student_assessment assessment
                     JOIN student ON student.student_id = assessment.student_id
                     WHERE assessment.assessment_id = $1
                       AND student.user_id = $2
                       AND assessment.status = 'unpaid'
                     FOR UPDATE OF assessment`,
                    [assessmentId, req.user.id]
                );
                if (!lockedAssessment.rowCount) {
                    throw new Error("This assessment is not available for payment.");
                }
                const previousCheckout = await client.query(
                    `SELECT purchase.purchase_id, purchase.purchase_ref,
                            payment.xendit_invoice_url,
                            payment.created_at < NOW() - INTERVAL '48 hours' AS expired,
                            payment.created_at < NOW() - INTERVAL '5 minutes' AS stale_without_url
                     FROM purchase
                     JOIN payment ON payment.purchase_id = purchase.purchase_id
                     WHERE purchase.assessment_id = $1
                       AND payment.payment_status = 'pending'
                     ORDER BY purchase.purchase_id DESC
                     LIMIT 1`,
                    [assessmentId]
                );
                if (previousCheckout.rowCount) {
                    const previous = previousCheckout.rows[0];
                    if (previous.xendit_invoice_url && !previous.expired) {
                        await client.query("COMMIT");
                        return res.json({
                            transactionId: previous.purchase_ref,
                            checkoutUrl: previous.xendit_invoice_url
                        });
                    }
                    if (!previous.xendit_invoice_url && !previous.stale_without_url) {
                        throw new Error("A checkout for this assessment is already being prepared. Try again shortly.");
                    }
                    await client.query(
                        "UPDATE payment SET payment_status = 'failed' WHERE purchase_id = $1",
                        [previous.purchase_id]
                    );
                    await client.query(
                        "UPDATE purchase SET purchase_status = 'failed' WHERE purchase_id = $1",
                        [previous.purchase_id]
                    );
                }
            }
            const purchase = await client.query(
                `INSERT INTO purchase
                    (purchase_ref, user_id, student_id, total_amount, purchase_status, assessment_id)
                 VALUES ($1, $2, $3, $4, 'pending', $5)
                 RETURNING purchase_id`,
                [
                    transactionId,
                    req.user.id,
                    student?.rows[0]?.student_id || null,
                    order.totalCents / 100,
                    assessmentId
                ]
            );
            const purchaseId = purchase.rows[0].purchase_id;
            await client.query(
                `INSERT INTO payment (purchase_id, amount, transaction_ref, payment_status)
                 VALUES ($1, $2, $3, 'pending')`,
                [purchaseId, order.totalCents / 100, transactionId]
            );
            for (const item of order.items) {
                const catalogItem = await client.query(
                    "SELECT item_id, is_claimable FROM item WHERE product_code = $1 AND is_available = TRUE",
                    [item.id]
                );
                if (!catalogItem.rowCount) {
                    throw new Error(`${item.name} is no longer available.`);
                }
                const purchaseItem = await client.query(
                    `INSERT INTO purchase_item
                        (purchase_id, item_id, quantity, unit_price, subtotal)
                     VALUES ($1, $2, $3, $4, $5)
                     RETURNING purchase_item_id`,
                    [
                        purchaseId,
                        catalogItem.rows[0].item_id,
                        item.quantity,
                        item.priceCents / 100,
                        item.priceCents * item.quantity / 100
                    ]
                );
                if (catalogItem.rows[0].is_claimable) {
                    await client.query(
                        "INSERT INTO claim (purchase_item_id) VALUES ($1)",
                        [purchaseItem.rows[0].purchase_item_id]
                    );
                }
            }
            await client.query("COMMIT");
        } catch (error) {
            await client.query("ROLLBACK");
            if ([
                "Your student profile is not configured.",
                "This assessment is not available for payment.",
                "A checkout for this assessment is already being prepared. Try again shortly."
            ].includes(error.message)) {
                return res.status(409).json({ error: error.message });
            }
            throw error;
        } finally {
            client.release();
        }

        const appUrl = (process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, "");
        const receiptPath = req.user.role === "staff"
            ? "/staff.html/staff-receipt.html"
            : "/student.html/payment-receipt.html";
        const paymentPath = req.user.role === "staff"
            ? "/staff.html/staff-payment.html"
            : "/student.html/payment.html";
        const successUrl = new URL(receiptPath, appUrl);
        successUrl.searchParams.set("transactionId", transactionId);
        const cancelUrl = new URL(paymentPath, appUrl);
        cancelUrl.searchParams.set("cancelled", "1");
        if (assessmentId !== null) {
            cancelUrl.searchParams.set("assessmentId", String(assessmentId));
        }

        let providerResponse;
        try {
            // Xendit hosts the payment form. Only GCash is allowed for this invoice.
            providerResponse = await fetch("https://api.xendit.co/v2/invoices", {
                method: "POST",
                headers: {
                    Authorization: `Basic ${Buffer.from(`${secretKey}:`).toString("base64")}`,
                    "Content-Type": "application/json",
                    Accept: "application/json"
                },
                body: JSON.stringify({
                    external_id: transactionId,
                    amount: order.totalCents / 100,
                    description: `NWSSU payment ${transactionId}`,
                    currency: "PHP",
                    payment_methods: ["GCASH"],
                    invoice_duration: 172800,
                    success_redirect_url: successUrl.toString(),
                    failure_redirect_url: cancelUrl.toString(),
                    callback_url: `${appUrl}/api/xendit/webhook`,
                    customer: {
                        given_names: req.user.username
                    }
                })
            });
        } catch (error) {
            await markPaymentFailed(transactionId);
            console.error("Xendit invoice request failed:", error.message);
            return res.status(502).json({ error: "Unable to connect to Xendit. Please try again." });
        }

        const providerBody = await providerResponse.json().catch(() => null);
        const checkoutUrl = providerBody?.invoice_url;
        if (!providerResponse.ok || !providerBody?.id || !checkoutUrl) {
            await markPaymentFailed(transactionId);
            console.error("Xendit invoice creation failed with status", providerResponse.status);
            return res.status(502).json({ error: "Xendit could not start checkout. Please try again." });
        }

        await pool.query(
            "UPDATE payment SET xendit_invoice_id = $1, xendit_invoice_url = $2 WHERE transaction_ref = $3",
            [providerBody.id, checkoutUrl, transactionId]
        );
        return res.status(201).json({ transactionId, checkoutUrl });
    })
);

function uploadDocuments(req, res, next) {
    upload.array("documents", 5)(req, res, (error) => {
        if (error instanceof multer.MulterError) {
            return res.status(400).json({
                error: error.code === "LIMIT_FILE_SIZE"
                    ? "One of the documents exceeds the 10 MB limit."
                    : "The document upload is invalid."
            });
        }
        if (error) return res.status(400).json({ error: error.message });
        next();
    });
}

async function removeUploadedFiles(files) {
    await Promise.all((files || []).map((file) =>
        fs.unlink(file.path).catch(() => undefined)
    ));
}

app.post(
    // BUDGET REQUESTS
    // Staff submit a request and optional PDF/JPG/PNG attachments. The server
    // saves the files locally, stores their database metadata, and notifies admins.
    "/api/budget-requests",
    authenticate,
    allowRoles("cashier"),
    uploadDocuments,
    asyncRoute(async (req, res) => {
        const department = typeof req.body.department === "string"
            ? req.body.department.trim()
            : "";
        const purpose = typeof req.body.purpose === "string"
            ? req.body.purpose.trim()
            : "";
        const requestedCents = Math.round(Number(req.body.amount) * 100);
        let neededDate = null;

        if (typeof req.body.dateNeeded === "string" && req.body.dateNeeded.trim()) {
            const parsed = new Date(req.body.dateNeeded);
            if (Number.isNaN(parsed.getTime())) {
                await removeUploadedFiles(req.files);
                return res.status(400).json({ error: "The needed date is invalid." });
            }
            neededDate = parsed.toISOString().slice(0, 10);
        }

        if (department.length < 2 || purpose.length < 2 ||
            !Number.isSafeInteger(requestedCents) ||
            requestedCents < 100) {
            await removeUploadedFiles(req.files);
            return res.status(400).json({
                error: "Department, purpose, and a valid requested amount are required."
            });
        }

        const requestId = `BR-${new Date().getUTCFullYear()}-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
        const client = await pool.connect();
        try {
            await client.query("BEGIN");
            await client.query(
                `INSERT INTO budget_requests
                    (id, requester_id, department, purpose, requested_cents, needed_date)
                 VALUES ($1, $2, $3, $4, $5, $6)`,
                [requestId, req.user.id, department, purpose, requestedCents, neededDate]
            );
            for (const file of req.files || []) {
                await client.query(
                    `INSERT INTO budget_documents
                        (request_id, original_name, stored_name, mime_type, file_size)
                     VALUES ($1, $2, $3, $4, $5)`,
                    [requestId, file.originalname, file.filename, file.mimetype, file.size]
                );
            }

            const adminResult = await client.query(
                "SELECT user_id AS id FROM user_account WHERE role = 'admin'"
            );
            for (const admin of adminResult.rows) {
                await client.query(
                    `INSERT INTO notifications
                        (recipient_id, kind, title, message, related_id)
                     VALUES ($1, 'budget_request', 'New Budget Request',
                             $2, $3)`,
                    [
                        admin.id,
                        `${req.user.username} submitted a budget request of ₱${(requestedCents / 100).toFixed(2)}.`,
                        requestId
                    ]
                );
            }
            await client.query("COMMIT");
            return res.status(201).json({
                request: {
                    id: requestId,
                    department,
                    purpose,
                    requestedAmount: requestedCents / 100,
                    neededDate,
                    status: "pending"
                }
            });
        } catch (error) {
            await client.query("ROLLBACK");
            await removeUploadedFiles(req.files);
            throw error;
        } finally {
            client.release();
        }
    })
);

app.get("/api/budget-requests", authenticate, asyncRoute(async (req, res) => {
    const filter = req.user.role === "staff"
        ? "WHERE b.requester_id = $1"
        : "";
    const parameters = req.user.role === "staff" ? [req.user.id] : [];

    const result = await pool.query(
        `SELECT b.id, u.username AS requester, b.department, b.purpose,
                b.requested_cents AS "requestedCents", b.needed_date AS "neededDate",
                b.status, b.decision_note AS "decisionNote",
                b.created_at AS "createdAt",
                COALESCE(
                    json_agg(
                        json_build_object(
                            'id', d.id,
                            'name', d.original_name,
                            'mimeType', d.mime_type,
                            'size', d.file_size
                        ) ORDER BY d.id
                    ) FILTER (WHERE d.id IS NOT NULL),
                    '[]'::json
                ) AS documents
         FROM budget_requests b
         JOIN user_account u ON u.user_id = b.requester_id
         LEFT JOIN budget_documents d ON d.request_id = b.id
         ${filter}
         GROUP BY b.id, u.username
         ORDER BY b.created_at DESC`,
        parameters
    );

    return res.json({
        requests: result.rows.map((row) => ({
            id: row.id,
            requester: row.requester,
            department: row.department,
            purpose: row.purpose,
            requestedAmount: row.requestedCents / 100,
            requestedCents: row.requestedCents,
            neededDate: row.neededDate,
            status: row.status,
            decisionNote: row.decisionNote,
            createdAt: row.createdAt,
            documents: row.documents
        }))
    });
}));

app.get(
    "/api/budget-requests/:requestId/documents/:documentId",
    authenticate,
    asyncRoute(async (req, res) => {
        const result = await pool.query(
            `SELECT d.original_name, d.stored_name, d.mime_type, b.requester_id
             FROM budget_documents d
             JOIN budget_requests b ON b.id = d.request_id
             WHERE d.request_id = $1 AND d.id = $2`,
            [req.params.requestId, req.params.documentId]
        );
        if (!result.rowCount) return res.status(404).json({ error: "Document not found." });
        const document = result.rows[0];
        if (!["admin", "staff"].includes(req.user.role) ||
            (req.user.role === "staff" && document.requester_id !== req.user.id)) {
            return res.status(403).json({ error: "You cannot access this document." });
        }
        res.setHeader("Content-Type", document.mime_type);
        res.setHeader("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(document.original_name)}`);
        return res.sendFile(path.join(uploadRoot, document.stored_name), {
            dotfiles: "deny"
        });
    })
);

app.patch(
    "/api/budget-requests/:requestId",
    authenticate,
    allowRoles("cashier"),
    asyncRoute(async (req, res) => {
        const status = req.body?.status;
        if (!["approved", "rejected"].includes(status)) {
            return res.status(400).json({ error: "Status must be approved or rejected." });
        }
        const note = typeof req.body?.note === "string"
            ? req.body.note.trim().slice(0, 2000)
            : null;

        const result = await pool.query(
            `UPDATE budget_requests
             SET status = $1, decision_note = $2, decided_by = $3, decided_at = NOW()
             WHERE id = $4 AND status = 'pending'
             RETURNING id`,
            [status, note, req.user.id, req.params.requestId]
        );
        if (!result.rowCount) {
            return res.status(409).json({ error: "This request is no longer pending." });
        }
        return res.json({ success: true });
    })
);

app.post(
    "/api/cash-advances",
    authenticate,
    allowRoles("cashier"),
    uploadDocuments,
    asyncRoute(async (req, res) => {
        const department = typeof req.body.department === "string"
            ? req.body.department.trim()
            : "";
        const purpose = typeof req.body.purpose === "string"
            ? req.body.purpose.trim()
            : "";
        const originalCents = Math.round(Number(req.body.originalAdvance) * 100);
        const expensesCents = Math.round(Number(req.body.totalExpenses) * 100);
        const returnedCents = Math.round(Number(req.body.cashReturned) * 100);

        if (department.length < 2 || purpose.length < 2 ||
            !Number.isSafeInteger(originalCents) || originalCents < 100 ||
            !Number.isSafeInteger(expensesCents) || expensesCents < 0 ||
            !Number.isSafeInteger(returnedCents) || returnedCents < 0 ||
            expensesCents + returnedCents !== originalCents) {
            await removeUploadedFiles(req.files);
            return res.status(400).json({
                error: "Check the department, purpose, and advance accounting totals."
            });
        }

        const advanceId = `CA-${new Date().getUTCFullYear()}-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
        const client = await pool.connect();
        try {
            await client.query("BEGIN");
            await client.query(
                `INSERT INTO cash_advances
                    (id, submitter_id, department, purpose,
                     original_advance_cents, total_expenses_cents, cash_returned_cents)
                 VALUES ($1, $2, $3, $4, $5, $6, $7)`,
                [advanceId, req.user.id, department, purpose,
                    originalCents, expensesCents, returnedCents]
            );
            for (const file of req.files || []) {
                await client.query(
                    `INSERT INTO cash_advance_documents
                        (advance_id, original_name, stored_name, mime_type, file_size)
                     VALUES ($1, $2, $3, $4, $5)`,
                    [advanceId, file.originalname, file.filename, file.mimetype, file.size]
                );
            }
            const adminResult = await client.query(
                "SELECT user_id AS id FROM user_account WHERE role = 'admin'"
            );
            for (const admin of adminResult.rows) {
                await client.query(
                    `INSERT INTO notifications
                        (recipient_id, kind, title, message, related_id)
                     VALUES ($1, 'cash_advance', 'New Cash Advance Return',
                             $2, $3)`,
                    [
                        admin.id,
                        `${req.user.username} submitted a cash advance return for verification.`,
                        advanceId
                    ]
                );
            }
            await client.query("COMMIT");
            return res.status(201).json({ advance: { id: advanceId, status: "pending" } });
        } catch (error) {
            await client.query("ROLLBACK");
            await removeUploadedFiles(req.files);
            throw error;
        } finally {
            client.release();
        }
    })
);

app.get("/api/cash-advances", authenticate, asyncRoute(async (req, res) => {
    const filter = req.user.role === "staff"
        ? "WHERE c.submitter_id = $1"
        : "";
    const parameters = req.user.role === "staff" ? [req.user.id] : [];
    const result = await pool.query(
        `SELECT c.id, u.username AS submitter, c.department, c.purpose,
                c.original_advance_cents AS "originalAdvanceCents",
                c.total_expenses_cents AS "totalExpensesCents",
                c.cash_returned_cents AS "cashReturnedCents",
                c.status, c.verification_note AS "verificationNote",
                c.received_at AS "receivedAt",
                COALESCE(
                    json_agg(
                        json_build_object(
                            'id', d.id,
                            'name', d.original_name,
                            'mimeType', d.mime_type,
                            'size', d.file_size
                        ) ORDER BY d.id
                    ) FILTER (WHERE d.id IS NOT NULL),
                    '[]'::json
                ) AS documents
         FROM cash_advances c
         JOIN user_account u ON u.user_id = c.submitter_id
         LEFT JOIN cash_advance_documents d ON d.advance_id = c.id
         ${filter}
         GROUP BY c.id, u.username
         ORDER BY c.received_at DESC`,
        parameters
    );
    return res.json({
        advances: result.rows.map((row) => ({
            id: row.id,
            submitter: row.submitter,
            department: row.department,
            purpose: row.purpose,
            originalAdvance: row.originalAdvanceCents / 100,
            totalExpenses: row.totalExpensesCents / 100,
            cashReturned: row.cashReturnedCents / 100,
            status: row.status,
            verificationNote: row.verificationNote,
            receivedAt: row.receivedAt,
            documents: row.documents
        }))
    });
}));

app.get(
    "/api/cash-advances/:advanceId/documents/:documentId",
    authenticate,
    asyncRoute(async (req, res) => {
        const result = await pool.query(
            `SELECT d.original_name, d.stored_name, d.mime_type, c.submitter_id
             FROM cash_advance_documents d
             JOIN cash_advances c ON c.id = d.advance_id
             WHERE d.advance_id = $1 AND d.id = $2`,
            [req.params.advanceId, req.params.documentId]
        );
        if (!result.rowCount) return res.status(404).json({ error: "Document not found." });
        const document = result.rows[0];
        if (!["admin", "staff"].includes(req.user.role) ||
            (req.user.role === "staff" && document.submitter_id !== req.user.id)) {
            return res.status(403).json({ error: "You cannot access this document." });
        }
        res.setHeader("Content-Type", document.mime_type);
        res.setHeader("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(document.original_name)}`);
        return res.sendFile(path.join(uploadRoot, document.stored_name), {
            dotfiles: "deny"
        });
    })
);

app.patch(
    "/api/cash-advances/:advanceId",
    authenticate,
    allowRoles("cashier"),
    asyncRoute(async (req, res) => {
        if (!["pending", "verified", "discrepancy"].includes(req.body?.status)) {
            return res.status(400).json({
                error: "Status must be pending, verified, or discrepancy."
            });
        }
        const note = typeof req.body.note === "string"
            ? req.body.note.trim().slice(0, 2000)
            : null;
        const result = await pool.query(
            `UPDATE cash_advances
             SET status = $1,
                 verification_note = CASE WHEN $1 = 'pending' THEN NULL ELSE $2 END,
                 verified_by = CASE WHEN $1 = 'pending' THEN NULL ELSE $3 END,
                 verified_at = CASE WHEN $1 = 'pending' THEN NULL ELSE NOW() END
             WHERE id = $4
             RETURNING id`,
            [req.body.status, note, req.user.id, req.params.advanceId]
        );
        if (!result.rowCount) {
            return res.status(404).json({ error: "Cash advance return not found." });
        }
        return res.json({ success: true });
    })
);

app.get("/api/notifications", authenticate, asyncRoute(async (req, res) => {
    const result = await pool.query(
        `SELECT id, kind, title, message, related_id AS "relatedId",
                read_at AS "readAt", created_at AS "createdAt"
         FROM notifications
         WHERE recipient_id = $1
         ORDER BY created_at DESC
         LIMIT 100`,
        [req.user.id]
    );
    return res.json({ notifications: result.rows });
}));

app.patch(
    "/api/notifications/:notificationId/read",
    authenticate,
    asyncRoute(async (req, res) => {
        await pool.query(
            `UPDATE notifications SET read_at = NOW()
             WHERE id = $1 AND recipient_id = $2`,
            [req.params.notificationId, req.user.id]
        );
        return res.json({ success: true });
    })
);

app.patch(
    "/api/notifications/read-all",
    authenticate,
    asyncRoute(async (req, res) => {
        await pool.query(
            "UPDATE notifications SET read_at = NOW() WHERE recipient_id = $1 AND read_at IS NULL",
            [req.user.id]
        );
        return res.json({ success: true });
    })
);

app.get("/api/claims", authenticate, allowRoles("asbao"), asyncRoute(async (req, res) => {
    const result = await pool.query(
        `SELECT line.purchase_item_id AS "itemId",
                purchase.purchase_ref AS "transactionId",
                student.student_no AS "studentId",
                student.full_name AS "studentName",
                item.product_code AS "productId",
                item.item_name AS item,
                line.quantity,
                purchase.purchase_date AS "purchaseDate",
                claim.claim_date AS "claimDate",
                COALESCE(claim.claim_status, 'unclaimed') AS status
         FROM purchase_item line
         JOIN purchase ON purchase.purchase_id = line.purchase_id
         JOIN user_account account ON account.user_id = purchase.user_id
         JOIN student ON student.student_id = purchase.student_id
         JOIN item ON item.item_id = line.item_id
         JOIN claim ON claim.purchase_item_id = line.purchase_item_id
         WHERE purchase.purchase_status = 'paid'
           AND account.role = 'student'
           AND item.is_claimable = TRUE
         ORDER BY purchase.purchase_date DESC, line.purchase_item_id DESC
         LIMIT 1000`
    );
    return res.json({
        claims: result.rows.map((row) => ({
            ...row,
            status: row.status === "claimed" ? "Claimed" : "Unclaimed"
        }))
    });
}));

app.patch(
    "/api/claims/:itemId",
    authenticate,
    allowRoles("asbao"),
    asyncRoute(async (req, res) => {
        if (req.body?.status !== "Claimed") {
            return res.status(400).json({ error: "Only a claim confirmation is supported." });
        }

        const result = await pool.query(
            `UPDATE claim
             SET claim_status = 'claimed',
                 claim_date = NOW(),
                 received_by = $2
             FROM purchase_item line
             JOIN purchase ON purchase.purchase_id = line.purchase_id
             JOIN user_account account ON account.user_id = purchase.user_id
             JOIN item ON item.item_id = line.item_id AND item.is_claimable = TRUE
             WHERE claim.purchase_item_id = $1
               AND line.purchase_item_id = claim.purchase_item_id
               AND purchase.purchase_status = 'paid'
               AND account.role = 'student'
               AND claim.claim_status = 'unclaimed'
             RETURNING claim.claim_id`,
            [req.params.itemId, req.user.username]
        );
        if (!result.rowCount) {
            return res.status(409).json({ error: "This item is no longer available to claim." });
        }
        return res.json({ success: true });
    })
);

app.use("/api", (_req, res) => res.status(404).json({ error: "API endpoint not found." }));

app.use(asyncRoute(async (req, res, next) => {
    if (!["GET", "HEAD"].includes(req.method)) return next();

    const protectedSections = [
        { prefix: "/student.html/", role: "student" },
        { prefix: "/admin.html/", role: "cashier" },
        { prefix: "/admin2.html/", role: "asbao" }
    ];
    const section = protectedSections.find((candidate) =>
        req.path.startsWith(candidate.prefix)
    );
    if (!section) return next();

    const session = await findSessionUser(req, res);
    if (!session) return res.redirect("/login.html");

    const receiptViewer = [
        "/student.html/payment-receipt.html",
        "/staff.html/staff-receipt.html"
    ].includes(req.path);
    const roleIsAllowed = session.user.role === section.role ||
        (receiptViewer && ["admin", "admin2"].includes(session.user.role));
    if (!roleIsAllowed) return res.sendStatus(403);
    next();
}));

app.use((req, res, next) => {
    const restrictedPaths = ["/server", "/node_modules", "/.git", "/.vscode"];
    if (restrictedPaths.some((prefix) => req.path === prefix || req.path.startsWith(`${prefix}/`)) ||
        req.path === "/package.json" || req.path === "/package-lock.json") {
        return res.sendStatus(404);
    }
    next();
});

app.use(express.static(projectRoot, {
    dotfiles: "deny",
    index: "index.html",
    setHeaders(res) {
        res.setHeader("Cache-Control", "no-store");
    }
}));

app.use((error, _req, res, _next) => {
    console.error("Request failed:", error);
    if (res.headersSent) return;
    res.status(500).json({ error: "An unexpected server error occurred." });
});

async function initializeDatabase() {
    if (!process.env.DATABASE_URL) {
        throw new Error("DATABASE_URL is required. Set it in the project .env file.");
    }

    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        // Run schema updates and data migrations in order. A failure rolls back
        // the whole group so startup cannot leave a half-updated database.
        for (const migration of [
            "migrations/001-rename-accounts.sql",
            "schema.sql",
            "migrations/002-migrate-transactions.sql",
            "migrations/003-add-xendit-invoice.sql",
            "migrations/004-remove-obsolete-payment-provider.sql",
            "migrations/005-add-student-assessments.sql",
            "migrations/006-add-academic-structure.sql",
            "migrations/007-link-student-programs.sql",
            "migrations/008-add-booklet-configurations.sql",
            "migrations/009-align-bs-cs-subject-schedule.sql"
        ]) {
            await client.query(
                await fs.readFile(path.join(__dirname, migration), "utf8")
            );
        }
        await client.query("COMMIT");
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
    await fs.mkdir(uploadRoot, { recursive: true });

    const accounts = [
        ["2024-1001-1", "student", "testpassword123", "Student One", "1"],
        ["2024-1002-1", "student", "testpassword123", "Student Two", "2"],
        ["2024-1003-1", "student", "testpassword123", "Student Three", "3"],
        ["2024-2001-1", "cashier", "testpassword123", "Cashier One", null],
        ["2024-2002-1", "cashier", "testpassword123", "Cashier Two", null],
        ["2024-2003-1", "cashier", "testpassword123", "Cashier Three", null],
        ["cashier", "cashier", process.env.NWSSU_ADMIN_PASSWORD],
        ["asbao", "asbao", process.env.NWSSU_ADMIN2_PASSWORD]
    ];

    for (const accountEntry of accounts) {
        const [username, role, password, fullName, yearLevel] = accountEntry;
        if (!password || password.length < 12) {
            throw new Error(`${username} needs an initial password of at least 12 characters in .env.`);
        }

        const existing = await pool.query(
            "SELECT role, account_status FROM user_account WHERE username = $1",
            [username]
        );
        if (existing.rowCount) {
            if (existing.rows[0].role !== role) {
                throw new Error(`The existing ${username} account has an unexpected role.`);
            }
            if (username.startsWith("2024-")) {
                await pool.query(
                    "UPDATE user_account SET password = $1, account_status = 'active' WHERE username = $2",
                    [await hashPassword(password), username]
                );
            }
        } else {
            await pool.query(
                `INSERT INTO user_account (username, role, password)
                 VALUES ($1, $2, $3)
                 ON CONFLICT (username) DO NOTHING`,
                [username, role, await hashPassword(password)]
            );
        }
    }

    await pool.query(
        "UPDATE user_account SET account_status = 'inactive' WHERE username IN ('student', 'staff')"
    );

    for (const [username, fullName, courseProgram, yearLevel, contactNo, email, address] of [
        ["2024-1001-1", "Student One", "BSCS", 1, "09171234001", "student.one@example.test", "100 University Avenue, Catbalogan City, Samar"],
        ["2024-1002-1", "Student Two", "BSCS", 2, "09981234002", "student.two@example.test", "200 University Avenue, Catbalogan City, Samar"],
        ["2024-1003-1", "Student Three", "BSCS", 3, "09191234003", "student.three@example.test", "300 University Avenue, Catbalogan City, Samar"]
    ]) {
        await pool.query(
            `INSERT INTO student
                (user_id, student_no, full_name, course_program, year_level, contact_no, email, address,
                 department_id, program_id)
             SELECT user_id, $2, $3, $4, $5, $6, $7, $8,
                    program.department_id, program.program_id
             FROM user_account
             LEFT JOIN program ON LOWER(BTRIM(program.program_code)) = LOWER(BTRIM($4))
             WHERE username = $1 AND role = 'student'
             ON CONFLICT (user_id) DO UPDATE
             SET student_no = EXCLUDED.student_no,
                 full_name = EXCLUDED.full_name,
                 course_program = EXCLUDED.course_program,
                 year_level = EXCLUDED.year_level,
                 contact_no = EXCLUDED.contact_no,
                 email = EXCLUDED.email,
                 address = EXCLUDED.address,
                 department_id = EXCLUDED.department_id,
                 program_id = EXCLUDED.program_id`,
            [username, username, fullName, courseProgram, yearLevel, contactNo, email, address]
        );
    }

    for (const [username, fullName] of [
        ["2024-2001-1", "Cashier One"],
        ["2024-2002-1", "Cashier Two"],
        ["2024-2003-1", "Cashier Three"]
    ]) {
        await pool.query(
            `INSERT INTO administrator (user_id, full_name, position, employee_no)
             SELECT user_id, '${fullName}', 'Staff', '${username}'
             FROM user_account
             WHERE username = '${username}' AND role = 'cashier'
             ON CONFLICT (user_id) DO UPDATE
             SET full_name = EXCLUDED.full_name,
                 position = CASE WHEN administrator.position IS NULL OR administrator.position = '' THEN EXCLUDED.position ELSE administrator.position END,
                 employee_no = EXCLUDED.employee_no`
        );
    }

    await pool.query(
        `INSERT INTO student (user_id, student_no, full_name)
         SELECT user_id, username, username
         FROM user_account
         WHERE role = 'student'
         ON CONFLICT (user_id) DO NOTHING`
    );
    await pool.query(
        `INSERT INTO administrator (user_id, full_name, position)
         SELECT user_id, username, role
         FROM user_account
         WHERE role <> 'student'
         ON CONFLICT (user_id) DO NOTHING`
    );
    await pool.query(
        `UPDATE purchase
         SET student_id = student.student_id
         FROM student
         WHERE purchase.user_id = student.user_id
           AND purchase.student_id IS NULL`
    );
    await synchronizeCatalog();

    const budgetCount = await pool.query("SELECT COUNT(*)::int AS count FROM budget_requests");
    if (budgetCount.rows[0].count === 0) {
        const staff = await pool.query(
            "SELECT user_id AS id FROM user_account WHERE username = '2024-2001-1'"
        );
        if (staff.rowCount) {
            await pool.query(
                `INSERT INTO budget_requests
                    (id, requester_id, department, purpose, requested_cents,
                     needed_date, status)
                 VALUES
                    ('BR-2026-001', $1, 'Student Affairs',
                     'Student Organization Activity', 2500000,
                     '2026-11-20', 'pending'),
                    ('BR-2026-002', $1, 'Administration',
                     'Office Supplies', 800000,
                     '2026-11-15', 'approved'),
                    ('BR-2026-003', $1, 'College Office',
                     'Department Meeting', 500000,
                     '2026-11-10', 'rejected')
                 ON CONFLICT (id) DO NOTHING`,
                [staff.rows[0].id]
            );
        }
    }

    const cashCount = await pool.query("SELECT COUNT(*)::int AS count FROM cash_advances");
    if (cashCount.rows[0].count === 0) {
        const staff = await pool.query(
            "SELECT user_id AS id FROM user_account WHERE username = '2024-2001-1'"
        );
        if (staff.rowCount) {
            await pool.query(
                `INSERT INTO cash_advances
                    (id, submitter_id, department, purpose,
                     original_advance_cents, total_expenses_cents,
                     cash_returned_cents, status)
                 VALUES
                    ('CA-2026-002', $1, 'Student Affairs', 'School Activity',
                     1500000, 1200000, 300000, 'pending'),
                    ('CA-2026-001', $1, 'Administration', 'Office Supplies',
                     1000000, 850000, 150000, 'verified'),
                    ('CA-2026-003', $1, 'General Services', 'Equipment Purchase',
                     2000000, 1500000, 300000, 'discrepancy'),
                    ('CA-2026-004', $1, 'College Office', 'Office Materials',
                     500000, 420000, 80000, 'verified')
                 ON CONFLICT (id) DO NOTHING`,
                [staff.rows[0].id]
            );
        }
    }
}

async function start() {
    await initializeDatabase();
    const port = Number(process.env.PORT || 3000);
    app.listen(port, () => {
        console.log(`NWSSU payment system listening at http://localhost:${port}`);
    });
}

start().catch(async (error) => {
    console.error("Unable to start NWSSU payment system:", error.message);
    await pool.end();
    process.exitCode = 1;
});
