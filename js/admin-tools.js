// ================================================================
// FILE: admin-tools.js
// Purpose: This file handles student search and booklet configuration tools.
// The comments below explain the main functions and browser actions.
// ================================================================

// Run this page setup after the HTML document has finished loading.
document.addEventListener("DOMContentLoaded", function() {
    const message = document.getElementById("toolsMessage");
    const studentRows = document.getElementById("studentRows");
    const searchInput = document.getElementById("studentSearch");
    const departmentSelect = document.getElementById("bookletDepartment");
    const programSelect = document.getElementById("bookletProgram");
    const yearSelect = document.getElementById("bookletYear");
    const semesterSelect = document.getElementById("bookletSemester");
    const subjectField = document.getElementById("bookletSubjects");
    const quantityInput = document.getElementById("bookletQuantity");
    const total = document.getElementById("bookletTotal");
    const submit = document.getElementById("prepareBooklets");
    const confirmation = document.getElementById("bookletConfirmation");
    const configurationRows = document.getElementById("bookletOrderRows");
    let programs = [];
    let subjects = [];
    let searchRequest = 0;
    let subjectRequest = 0;
    let subjectsLoaded = false;

    // This function runs the 'cell' operation.
    function cell(value) {
        const element = document.createElement("td");
        element.textContent = value == null || value === "" ? "—" : String(value);
        return element;
    }

    // This function runs the 'showMessage' operation.
    function showMessage(text) {
        if (message) message.textContent = text;
        if (confirmation) {
            confirmation.textContent = "";
            confirmation.classList.remove("success");
        }
    }

    // This function runs the 'renderStudents' operation.
    function renderStudents(rows) {
        studentRows.replaceChildren();
        if (!rows.length) {
            const row = document.createElement("tr");
            const emptyCell = cell(searchInput.value.trim()
                ? "No record found."
                : "Enter a search term to find a student.");
            emptyCell.colSpan = 8;
            row.append(emptyCell);
            studentRows.append(row);
            return;
        }

        rows.forEach((student) => {
            const row = document.createElement("tr");
            row.append(
                cell(student.studentNo),
                cell(student.fullName),
                cell(student.email),
                cell(student.address),
                cell(student.department),
                cell(student.programName || student.courseProgram),
                cell(student.yearLevel),
                cell(student.contactNo)
            );
            studentRows.append(row);
        });
    }

    // This function runs the 'searchStudents' operation.
    async function searchStudents() {
        const requestId = ++searchRequest;
        const query = searchInput.value.trim();
        if (!query) {
            renderStudents([]);
            return;
        }
        try {
            const result = await Api.request(
                `/api/students?search=${encodeURIComponent(query)}`
            );
            if (requestId === searchRequest) renderStudents(result.students);
        } catch (error) {
            if (requestId === searchRequest) showMessage(error.message);
        }
    }

    // This function runs the 'updateTotal' operation.
    function updateTotal() {
        const quantity = Number(quantityInput.value);
        total.textContent = Number.isInteger(quantity) && quantity >= 0
            ? `${quantity} booklet${quantity === 1 ? "" : "s"} × ₱4.00 = ₱${(quantity * 4).toFixed(2)}`
            : "₱4.00 per booklet";
    }

    // This function runs the 'updateSelectedSubjectCount' operation.
    function updateSelectedSubjectCount() {
        const selectedCount = subjectField.querySelectorAll('input[type="checkbox"]:checked').length;
        quantityInput.value = selectedCount ? String(selectedCount * 2) : "";
        submit.disabled = !subjectsLoaded;
        updateTotal();
    }

    // This function runs the 'renderSubjects' operation.
    function renderSubjects(selectedIds, bookletCount, emptyMessage) {
        subjectField.replaceChildren();
        const legend = document.createElement("legend");
        legend.textContent = "Subjects";
        subjectField.append(legend);

        if (!subjects.length) {
            const note = document.createElement("p");
            note.textContent = emptyMessage ||
                "No subjects are assigned to this program, year level, and semester.";
            subjectField.append(note);
            subjectsLoaded = false;
            quantityInput.value = "";
            quantityInput.removeAttribute("max");
            submit.disabled = true;
            updateTotal();
            return;
        }

        const selectedSet = new Set((selectedIds || []).map(String));
        subjects.forEach((subject) => {
            const label = document.createElement("label");
            const input = document.createElement("input");
            input.type = "checkbox";
            input.value = subject.id;
            input.checked = selectedIds
                ? selectedSet.has(String(subject.id))
                : false;
            input.addEventListener("change", updateSelectedSubjectCount);
            label.append(input, document.createTextNode(
                ` ${subject.code ? `${subject.code} - ` : ""}${subject.title}`
            ));
            subjectField.append(label);
        });

        subjectsLoaded = true;
        updateSelectedSubjectCount();
    }

    // This function runs the 'loadSubjects' operation.
    async function loadSubjects() {
        const requestId = ++subjectRequest;
        subjects = [];
        renderSubjects(
            null,
            null,
            "Select a program, year level, and semester to load subjects."
        );
        const programId = programSelect.value;
        const yearLevel = yearSelect.value;
        const semester = semesterSelect.value;
        if (!programId || !yearLevel || !semester) return;

        try {
            const result = await Api.request(
                `/api/subjects?programId=${encodeURIComponent(programId)}` +
                `&yearLevel=${encodeURIComponent(yearLevel)}` +
                `&semester=${encodeURIComponent(semester)}`
            );
            if (requestId !== subjectRequest) return;
            subjects = result.subjects;
            renderSubjects(
                result.selectedSubjectIds,
                result.bookletCount,
                "No subjects are assigned to this program, year level, and semester."
            );
        } catch (error) {
            if (requestId !== subjectRequest) return;
            renderSubjects(null, null, error.message);
            showMessage(error.message);
        }
    }

    // This function runs the 'renderConfigurations' operation.
    function renderConfigurations(configurations) {
        configurationRows.replaceChildren();
        if (!configurations.length) {
            const row = document.createElement("tr");
            const emptyCell = cell("No booklet quantities configured yet.");
            emptyCell.colSpan = 6;
            row.append(emptyCell);
            configurationRows.append(row);
            return;
        }
        configurations.forEach((configuration) => {
            const row = document.createElement("tr");
            row.append(
                cell(configuration.departmentCode),
                cell(configuration.programName),
                cell(configuration.yearLevel),
                cell(configuration.semester),
                cell(configuration.subjectCount),
                cell(configuration.bookletCount)
            );
            configurationRows.append(row);
        });
    }

    // This function runs the 'loadConfigurations' operation.
    async function loadConfigurations() {
        const result = await Api.request("/api/booklet-configurations");
        renderConfigurations(result.configurations);
    }

    // This function runs the 'loadAcademicOptions' operation.
    async function loadAcademicOptions() {
        const result = await Api.request("/api/academic/options");
        programs = result.programs;
        result.departments.forEach((department) => {
            const option = document.createElement("option");
            option.value = department.id;
            option.textContent = `${department.code} - ${department.name}`;
            departmentSelect.append(option);
        });
    }

    if (departmentSelect) departmentSelect.addEventListener("change", function() {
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
                option.textContent = `${program.code || ""} ${program.name}`.trim();
                programSelect.append(option);
            });
        programSelect.disabled = !departmentSelect.value;
        loadSubjects();
    });

    if (programSelect) programSelect.addEventListener("change", loadSubjects);
    if (yearSelect) yearSelect.addEventListener("change", loadSubjects);
    if (semesterSelect) semesterSelect.addEventListener("change", loadSubjects);
    if (searchInput) searchInput.addEventListener("input", searchStudents);

    const bookletForm = document.getElementById("bookletForm");
    if (bookletForm) bookletForm.addEventListener("submit", async function(event) {
        event.preventDefault();
        const selectedSubjectIds = Array.from(
            subjectField.querySelectorAll('input[type="checkbox"]:checked'),
            (input) => Number(input.value)
        );
        const bookletCount = Number(quantityInput.value || 0);
        if (!programSelect.value || !yearSelect.value || !semesterSelect.value ||
            !subjectsLoaded || !Number.isInteger(bookletCount) ||
            bookletCount !== selectedSubjectIds.length * 2) {
            showMessage("Select a program, year, and semester, then verify the booklet quantity.");
            return;
        }
        submit.disabled = true;
        message.textContent = "";
        confirmation.textContent = "";
        confirmation.classList.remove("success");
        try {
            await Api.request("/api/booklet-configurations", {
                method: "PUT",
                body: {
                    programId: Number(programSelect.value),
                    yearLevel: Number(yearSelect.value),
                    semester: semesterSelect.value,
                    subjectIds: selectedSubjectIds,
                    bookletCount
                }
            });
            confirmation.textContent = "Booklet setup saved for this program, year, and semester.";
            confirmation.classList.add("success");
            subjectField.querySelectorAll('input[type="checkbox"]').forEach((input) => {
                input.checked = false;
            });
            await loadConfigurations();
        } catch (error) {
            showMessage(error.message);
        } finally {
            updateSelectedSubjectCount();
        }
    });

    if (studentRows && searchInput) renderStudents([]);
    if (bookletForm) {
        Promise.all([loadAcademicOptions(), loadConfigurations()])
            .catch((error) => showMessage(error.message));
    }
});
