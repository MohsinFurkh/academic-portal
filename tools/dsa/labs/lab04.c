// Lab 4. Compare a counted ring with a linked FIFO.
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>

enum { CAP = 3 };
typedef struct { int a[CAP]; size_t front, n; } Ring;

static bool put(Ring *q, int x) {
    if (q->n == CAP) return false;
    q->a[(q->front + q->n) % CAP] = x;
    ++q->n;
    return true;
}

static bool take(Ring *q, int *out) {
    if (!q->n) return false;
    *out = q->a[q->front];
    q->front = (q->front + 1) % CAP;
    --q->n;
    return true;
}

typedef struct Node { int x; struct Node *next; } Node;
typedef struct { Node *front, *rear; } Queue;

static bool enqueue(Queue *q, int x) {
    Node *p = malloc(sizeof *p);
    if (!p) return false;
    *p = (Node){x, NULL};
    if (q->rear) q->rear->next = p;
    else q->front = p;
    q->rear = p;
    return true;
}

static bool dequeue(Queue *q, int *out) {
    Node *p = q->front;
    if (!p) return false;
    *out = p->x;
    q->front = p->next;
    if (!q->front) q->rear = NULL;
    free(p);
    return true;
}

int main(void) {
    Ring ring = {0};
    Queue list = {0};
    int x, y;
    for (int i = 10; i <= 30; i += 10)
        if (!put(&ring, i) || !enqueue(&list, i)) goto fail;
    if (!take(&ring, &x) || !dequeue(&list, &y) || x != y)
        goto fail;
    if (!put(&ring, 40) || !enqueue(&list, 40)) goto fail;

    printf("Ring:");
    while (take(&ring, &x)) printf(" %d", x);
    printf("\nLinked:");
    while (dequeue(&list, &y)) printf(" %d", y);
    putchar('\n');
    return EXIT_SUCCESS;

fail:
    while (dequeue(&list, &y)) { }
    return EXIT_FAILURE;
}
