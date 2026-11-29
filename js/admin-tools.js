// Loads records for the admin tools and sends validated form data to the
// server. Prices and account changes are checked again by the server.
document.addEventListener("DOMContentLoaded", function() {
    const message = document.getElementById("toolsMessage");
    const studentRows = document.getElementById("studentRows");
    const employeeRows = document.getElementById("employeeRows");
    const feeRows = document.getElementById("feeRows");
    const feeTerm = document.getElementById("feeTerm");
    let studentSearchRequest = 0;
    let employeeSearchRequest = 0;

    function showMessage(text, isSuccess) {
        message.textContent = text;
        message.classList.toggle("success", Boolean(isSuccess));
    }

    function makeCell(value) {
        const cell = document.createElement("td");
        cell.textContent = value == null || value === "" ? "—" : String(value);
        return cell;
    }

    async function loadStudents() {
        const requestId = ++studentSearchRequest;
        const search = document.getElementById("studentSearch").value.trim();
        const result = await Api.request(`/api/students?search=${encodeURIComponent(search)}`);
        if (requestId !== studentSearchRequest) return;

        studentRows.replaceChildren();
        for (const student of result.students) {
            const row = document.createElement("tr");
            row.append(
                makeCell(student.studentNo),
                makeCell(student.fullName),
                makeCell(student.email),
                makeCell(student.address),
                makeCell(student.courseProgram),
                makeCell(student.yearLevel),
                makeCell(student.contactNo),
                makeCell("testpassword123")
            );
            studentRows.append(row);
        }
        if (!result.students.length) {
            const row = document.createElement("tr");
            const cell = makeCell("No matching students.");
            cell.colSpan = 8;
            row.append(cell);
            studentRows.append(row);
        }
    }

    async function loadEmployees() {
        const requestId = ++employeeSearchRequest;
        const search = document.getElementById("employeeSearch").value.trim();
        const result = await Api.request(`/api/employees?search=${encodeURIComponent(search)}`);
        if (requestId !== employeeSearchRequest) return;

        employeeRows.replaceChildren();
        for (const employee of result.employees) {
            const row = document.createElement("tr");
            row.append(
                makeCell(employee.fullName || employee.username),
                makeCell(employee.role),
                makeCell(employee.employeeNo),
                makeCell("testpassword123")
            );
            employeeRows.append(row);
        }
        if (!result.employees.length) {
            const row = document.createElement("tr");
            const cell = makeCell("No matching employees.");
            cell.colSpan = 4;
            row.append(cell);
            employeeRows.append(row);
        }
    }

    async function loadTermsAndFees() {
        const [termResult, feeResult] = await Promise.all([
            Api.request("/api/academic-terms"),
            Api.request("/api/program-fees")
        ]);
        const selectedTerm = feeTerm.value;
        feeTerm.replaceChildren();
        for (const term of termResult.terms) {
            const option = document.createElement("option");
            option.value = term.id;
            option.textContent = `${term.academicYear} - ${term.semester}`;
            feeTerm.append(option);
        }
        if (termResult.terms.some((term) => String(term.id) === selectedTerm)) {
            feeTerm.value = selectedTerm;
        }
        feeRows.replaceChildren();
        const peso = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
        for (const fee of feeResult.fees) {
            const row = document.createElement("tr");
            row.append(
                makeCell(`${fee.academicYear} - ${fee.semester}`),
                makeCell(fee.courseProgram),
                makeCell(fee.yearLevel || "All"),
                makeCell(fee.category),
                makeCell(fee.description),
                makeCell(peso.format(fee.amountCents / 100))
            );
            feeRows.append(row);
        }
        if (!termResult.terms.length) {
            const option = document.createElement("option");
            option.value = "";
            option.textContent = "Add an academic term first";
            feeTerm.append(option);
        }
    }

    document.getElementById("studentSearch").addEventListener("input", function() {
        loadStudents().catch((error) => showMessage(error.message));
    });
    document.getElementById("employeeSearch").addEventListener("input", function() {
        loadEmployees().catch((error) => showMessage(error.message));
    });

    document.getElementById("termForm").addEventListener("submit", async function(event) {
        event.preventDefault();
        try {
            await Api.request("/api/academic-terms", {
                method: "POST",
                body: {
                    academicYear: document.getElementById("academicYear").value.trim(),
                    semester: document.getElementById("semester").value
                }
            });
            showMessage("Academic term added.", true);
            await loadTermsAndFees();
        } catch (error) {
            showMessage(error.message);
        }
    });

    document.getElementById("feeForm").addEventListener("submit", async function(event) {
        event.preventDefault();
        const amount = Number(document.getElementById("feeAmount").value);
        const amountCents = Math.round(amount * 100);
        try {
            await Api.request("/api/program-fees", {
                method: "POST",
                body: {
                    termId: Number(feeTerm.value),
                    courseProgram: document.getElementById("feeProgram").value.trim(),
                    yearLevel: document.getElementById("feeYear").value,
                    category: document.getElementById("feeCategory").value,
                    description: document.getElementById("feeDescription").value.trim(),
                    amountCents
                }
            });
            showMessage("Program fee added. Generate assessments to make it payable.", true);
            document.getElementById("feeDescription").value = "";
            document.getElementById("feeAmount").value = "";
            await loadTermsAndFees();
        } catch (error) {
            showMessage(error.message);
        }
    });

    document.getElementById("generateAssessments").addEventListener("click", async function() {
        if (!feeTerm.value) {
            showMessage("Add and select an academic term first.");
            return;
        }
        try {
            const result = await Api.request("/api/assessments/generate", {
                method: "POST",
                body: { termId: Number(feeTerm.value) }
            });
            showMessage(`${result.generated} new student assessment(s) generated. Existing assessments were left unchanged.`, true);
        } catch (error) {
            showMessage(error.message);
        }
    });

    Promise.all([loadStudents(), loadEmployees(), loadTermsAndFees()])
        .catch((error) => showMessage(error.message));
});
