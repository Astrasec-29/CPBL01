
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <ctype.h>

#define MAX_STUDENTS 50
#define SUBJECTS 5
#define NAME_LEN 50
#define USN_LEN 12
#define PASS_MARK 35
#define DATA_FILE "students.txt"

static const char *data_file = DATA_FILE;

static const char *subject_name[SUBJECTS] = {
    "Maths", "Physics", "Chemistry", "C Prog", "English"
};

struct Student {
    char usn[USN_LEN];
    char name[NAME_LEN];
    int marks[SUBJECTS];
    int total;
    float average;
    float percent;
    int passed;
};

static struct Student list[MAX_STUDENTS];
static int count = 0;

/* =================================
   CALCULATIONS
================================= */

static void compute(struct Student *s)
{
    s->total = 0;
    s->passed = 1;

    for (int j = 0; j < SUBJECTS; j++) {
        s->total += s->marks[j];

        if (s->marks[j] < PASS_MARK)
            s->passed = 0;
    }

    s->average = (float)s->total / SUBJECTS;
    s->percent = s->total * 100.0f / (SUBJECTS * 100);
}

static int grade_index(float percent)
{
    if (percent >= 75) return 0;
    if (percent >= 60) return 1;
    if (percent >= 50) return 2;
    if (percent >= 35) return 3;
    return 4;
}

/* =================================
   VALIDATION
================================= */

static int valid_name(const char *s)
{
    if (strlen(s) == 0 || strlen(s) >= NAME_LEN)
        return 0;

    for (int i = 0; s[i] != '\0'; i++) {
        if (!isalpha((unsigned char)s[i]) && s[i] != ' ')
            return 0;
    }

    return 1;
}

static int valid_usn(const char *s)
{
    if (strlen(s) != USN_LEN - 1)
        return 0;

    for (int i = 0; s[i] != '\0'; i++) {
        if (!isalnum((unsigned char)s[i]))
            return 0;
    }

    return 1;
}

static void normalize_usn(char *usn)
{
    for (int i = 0; usn[i] != '\0'; i++)
        usn[i] = (char)toupper((unsigned char)usn[i]);
}

static int parse_int(const char *text, long *value)
{
    char *end;

    *value = strtol(text, &end, 10);

    return end != text && *end == '\0';
}

static int find_by_usn(const char *usn)
{
    for (int i = 0; i < count; i++) {
        if (strcmp(list[i].usn, usn) == 0)
            return i;
    }

    return -1;
}

/* =================================
   CASE-INSENSITIVE SEARCH
================================= */

static int contains_ci(const char *text, const char *key)
{
    char a[NAME_LEN], b[NAME_LEN];
    int i;

    for (i = 0; text[i] != '\0' && i < NAME_LEN - 1; i++)
        a[i] = (char)tolower((unsigned char)text[i]);

    a[i] = '\0';

    for (i = 0; key[i] != '\0' && i < NAME_LEN - 1; i++)
        b[i] = (char)tolower((unsigned char)key[i]);

    b[i] = '\0';

    return strstr(a, b) != NULL;
}

/* =================================
   FILE STORAGE
================================= */

static void load(void)
{
    FILE *f = fopen(data_file, "r");
    char line[256];

    if (f == NULL)
        return;

    while (count < MAX_STUDENTS &&
           fgets(line, sizeof(line), f) != NULL) {

        struct Student s;

        int n = sscanf(
            line,
            "%11[^|]|%49[^|]|%d|%d|%d|%d|%d",
            s.usn,
            s.name,
            &s.marks[0],
            &s.marks[1],
            &s.marks[2],
            &s.marks[3],
            &s.marks[4]
        );

        if (n == 7 &&
            valid_usn(s.usn) &&
            valid_name(s.name)) {

            int valid = 1;
            normalize_usn(s.usn);

            for (int j = 0; j < SUBJECTS; j++) {
                if (s.marks[j] < 0 || s.marks[j] > 100)
                    valid = 0;
            }

            if (valid && find_by_usn(s.usn) == -1) {
                compute(&s);
                list[count++] = s;
            }
        }
    }

    fclose(f);
}

static int save(void)
{
    FILE *f = fopen(data_file, "w");

    if (f == NULL)
        return 0;

    for (int i = 0; i < count; i++) {

        fprintf(f, "%s|%s",
                list[i].usn,
                list[i].name);

        for (int j = 0; j < SUBJECTS; j++)
            fprintf(f, "|%d", list[i].marks[j]);

        fprintf(f, "\n");
    }

    if (fclose(f) != 0)
        return 0;

    return 1;
}

/* =================================
   OUTPUT
================================= */

static void print_record(const struct Student *s)
{
    printf("%s|%s", s->usn, s->name);

    for (int j = 0; j < SUBJECTS; j++)
        printf("|%d", s->marks[j]);

    printf("|%d|%.2f|%.2f|%s\n",
           s->total,
           s->average,
           s->percent,
           s->passed ? "PASS" : "FAIL");
}

/* =================================
   LIST STUDENTS
================================= */

static void cmd_list(void)
{
    for (int i = 0; i < count; i++)
        print_record(&list[i]);
}

/* =================================
   ADD STUDENT
================================= */

static void cmd_add(int argc, char *argv[])
{
    long mark;
    struct Student s;

    if (argc != 9) {
        printf("ERROR|Expected USN, name and 5 marks\n");
        return;
    }

    if (count >= MAX_STUDENTS) {
        printf("ERROR|Storage is full\n");
        return;
    }

    if (!valid_usn(argv[2])) {
        printf("ERROR|USN must be exactly 11 letters and numbers\n");
        return;
    }

    strcpy(s.usn, argv[2]);
    normalize_usn(s.usn);

    if (find_by_usn(s.usn) != -1) {
        printf("ERROR|USN %s already exists\n", s.usn);
        return;
    }

    if (!valid_name(argv[3])) {
        printf("ERROR|Name can use only letters and spaces\n");
        return;
    }

    for (int j = 0; j < SUBJECTS; j++) {

        if (!parse_int(argv[4 + j], &mark) ||
            mark < 0 || mark > 100) {

            printf("ERROR|Marks must be numbers from 0 to 100\n");
            return;
        }

        s.marks[j] = (int)mark;
    }

    strcpy(s.name, argv[3]);

    compute(&s);

    list[count] = s;
    count++;

    if (!save()) {
        count--;
        printf("ERROR|Could not save the file\n");
        return;
    }

    printf("OK|Student added\n");
}

/* =================================
   DELETE STUDENT BY USN
================================= */

static void cmd_delete(int argc, char *argv[])
{
    char usn[USN_LEN];

    if (argc != 3 || !valid_usn(argv[2])) {

        printf("ERROR|USN must be exactly 11 letters and numbers\n");
        return;
    }

    strcpy(usn, argv[2]);
    normalize_usn(usn);

    int index = find_by_usn(usn);

    if (index == -1) {
        printf("ERROR|Student with USN %s not found\n", usn);
        return;
    }

    /* Keep a copy in case saving fails */
    struct Student deleted = list[index];

    /* Move remaining records one position back */
    for (int i = index; i < count - 1; i++) {
        list[i] = list[i + 1];
    }

    count--;

    /* Permanently save the updated records */
    if (!save()) {

        /* Restore the original record if saving fails */
        for (int i = count; i > index; i--) {
            list[i] = list[i - 1];
        }

        list[index] = deleted;
        count++;

        printf("ERROR|Could not save deleted student changes\n");
        return;
    }

    printf("OK|Student with USN %s deleted successfully\n", usn);
}

/* =================================
   SEARCH BY USN
================================= */

static void cmd_search_usn(int argc, char *argv[])
{
    char usn[USN_LEN];

    if (argc != 3 || !valid_usn(argv[2])) {
        printf("ERROR|USN must be exactly 11 letters and numbers\n");
        return;
    }

    strcpy(usn, argv[2]);
    normalize_usn(usn);

    int i = find_by_usn(usn);

    if (i == -1)
        printf("ERROR|No student with USN %s\n", usn);
    else
        print_record(&list[i]);
}

/* =================================
   SEARCH BY NAME
================================= */

static void cmd_search_name(int argc, char *argv[])
{
    if (argc != 3 || strlen(argv[2]) == 0) {
        printf("ERROR|Search text cannot be empty\n");
        return;
    }

    if (strlen(argv[2]) >= NAME_LEN) {
        printf("ERROR|Search text is too long\n");
        return;
    }

    int found = 0;

    for (int i = 0; i < count; i++) {

        if (contains_ci(list[i].name, argv[2])) {
            print_record(&list[i]);
            found++;
        }
    }

    if (found == 0)
        printf("ERROR|No matching students\n");
}

/* =================================
   STUDENT STATISTICS
================================= */

static void cmd_stats(void)
{
    int top = 0;
    int bands[5] = {0};
    int pass = 0;

    const char labels[] = "ABCDF";

    if (count == 0) {
        printf("ERROR|No records yet\n");
        return;
    }

    for (int i = 1; i < count; i++) {
        if (list[i].total > list[top].total)
            top = i;
    }

    printf("TOP|%s|%d|%.2f\n",
           list[top].name,
           list[top].total,
           list[top].percent);

    for (int j = 0; j < SUBJECTS; j++) {

        int hi = 0;
        int lo = 0;

        for (int i = 1; i < count; i++) {

            if (list[i].marks[j] > list[hi].marks[j])
                hi = i;

            if (list[i].marks[j] < list[lo].marks[j])
                lo = i;
        }

        printf("HIGH|%s|%d|%s\n",
               subject_name[j],
               list[hi].marks[j],
               list[hi].name);

        printf("LOW|%s|%d|%s\n",
               subject_name[j],
               list[lo].marks[j],
               list[lo].name);
    }

    for (int i = 0; i < count; i++) {

        bands[grade_index(list[i].percent)]++;

        if (list[i].passed)
            pass++;
    }

    for (int g = 0; g < 5; g++) {
        printf("BAND|%c|%d\n", labels[g], bands[g]);
    }

    printf("PASSFAIL|%d|%d\n", pass, count - pass);
}

/* =================================
   MAIN FUNCTION
================================= */

int main(int argc, char *argv[])
{
    const char *configured_data_file = getenv("STUDENT_DATA_FILE");

    if (configured_data_file != NULL && configured_data_file[0] != '\0')
        data_file = configured_data_file;

    if (argc < 2) {
        printf("ERROR|No command given\n");
        return 0;
    }

    load();

    if (strcmp(argv[1], "list") == 0) {

        cmd_list();

    } else if (strcmp(argv[1], "add") == 0) {

        cmd_add(argc, argv);

    } else if (strcmp(argv[1], "delete") == 0) {

        cmd_delete(argc, argv);

    } else if (strcmp(argv[1], "search_usn") == 0) {

        cmd_search_usn(argc, argv);

    } else if (strcmp(argv[1], "search_name") == 0) {

        cmd_search_name(argc, argv);

    } else if (strcmp(argv[1], "stats") == 0) {

        cmd_stats();

    } else {

        printf("ERROR|Unknown command\n");
    }

    return 0;
}
