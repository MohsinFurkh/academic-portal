// Lab 1. A dynamic array of records with two possible result formats.
#include <stdio.h>
#include <stdlib.h>

typedef enum { SCORE, GRADE } Kind;
typedef struct {
    unsigned id;
    Kind kind;
    union { int score; char grade; } result;
} Record;

int main(void) {
    const size_t n = 3;
    Record *rows = calloc(n, sizeof *rows);
    if (!rows) return EXIT_FAILURE;

    rows[0] = (Record){101, SCORE, {.score = 82}};
    rows[1] = (Record){102, GRADE, {.grade = 'A'}};
    rows[2] = (Record){103, SCORE, {.score = 73}};

    for (size_t i = 0; i < n; ++i) {
        const Record *r = &rows[i];
        if (r->kind == SCORE)
            printf("%u score %d\n", r->id, r->result.score);
        else
            printf("%u grade %c\n", r->id, r->result.grade);
    }
    free(rows);
    return EXIT_SUCCESS;
}
