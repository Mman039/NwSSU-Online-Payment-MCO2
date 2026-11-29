// Loads records for the admin tools and sends validated form data to the
// server. Prices and account changes are checked again by the server.
document.addEventListener("DOMContentLoaded", function() {
    const message = document.getElementById("toolsMessage");
    const studentRows = document.getElementById("studentRows");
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

    async function loadAcademicOptions() {
        const result = await Api.request("/api/academic/options");
        const departmentSelect = document.getElementById("feeDepartment");
        const programSelect = document.getElementById("feeProgram");
        departmentSelect.replaceChildren();
        const departmentPlaceholder = document.createElement("option");
        departmentPlaceholder.value = "";
        departmentPlaceholder.textContent = "Select department";
        departmentSelect.append(departmentPlaceholder);
        result.departments.forEach((department) => {
            const option = document.createElement("option");
            option.value = department.id;
            option.textContent = `${department.code} - ${department.name}`;
            departmentSelect.append(option);
        });
        departmentSelect.dataset.programs = JSON.stringify(result.programs);
        departmentSelect.addEventListener("change", function() {
            const programs = JSON.parse(departmentSelect.dataset.programs || "[]");
            programSelect.replaceChildren();
            const placeholder = document.createElement("option");
            placeholder.value = "";
            placeholder.textContent = "Select program";
            programSelect.append(placeholder);
            programs
                .filter((program) => String(program.departmentId) === departmentSelect.value)
                .forEach((program) => {
                    const option = document.createElement("option");
                    option.value = program.id;
                    option.textContent = `${program.code} - ${program.name}`;
                    programSelect.append(option);
                });
            loadSubjects();
        });
    }

    async function loadSubjects() {
        const programId = document.getElementById("feeProgram").value;
        const yearLevel = document.getElementById("feeYear").value;
        const semester = document.getElementById("feeSemester").value;
        const rows = document.getElementById("subjectRows");
        rows.replaceChildren();
        if (!programId || !yearLevel || !semester) return;
        try {
            const result = await Api.request(
                `/api/subjects?programId=${encodeURIComponent(programId)}&yearLevel=${encodeURIComponent(yearLevel)}&semester=${encodeURIComponent(semester)}`
            );
            if (!result.subjects.length) {
                const row = document.createElement("tr");
                const cell = document.createElement("td");
                cell.colSpan = 3;
                cell.textContent = "No subjects found.";
                row.append(cell);
                rows.append(row);
                return;
            }
            result.subjects.forEach((subject) => {
                const row = document.createElement("tr");
                row.append(makeCell(subject.code), makeCell(subject.title), makeCell(subject.units));
                rows.append(row);
            });
        } catch (error) {
            showMessage(error.message);
        }
    }

    document.getElementById("studentSearch").addEventListener("input", function() {
        loadStudents().catch((error) => showMessage(error.message));
    });
    document.getElementById("feeProgram").addEventListener("change", loadSubjects);
    document.getElementById("feeYear").addEventListener("change", loadSubjects);
    document.getElementById("feeSemester").addEventListener("change", loadSubjects);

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
        const programSelect = document.getElementById("feeProgram");
        const courseProgram = programSelect.selectedOptions[0]?.textContent || "";
        try {
            await Api.request("/api/program-fees", {
                method: "POST",
                body: {
                    termId: Number(feeTerm.value),
                    courseProgram,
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

    Promise.all([loadStudents(), loadTermsAndFees(), loadAcademicOptions()])
        .catch((error) => showMessage(error.message));
});
