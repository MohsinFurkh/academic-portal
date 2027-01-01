"""CSEG1043 · Unit III (23–32) and Unit IV (33–42)."""

from dsa_model import L


LESSONS = [
    # Unit III
    L(
        "Array stacks and LIFO",
        "An editor has recorded a paste, a deletion and a style change. Which record should Undo read first, and how can it do that without searching the history?",
        [
            ("The stack contract", "Push adds an item at the top. Pop removes and returns the top item. Peek reads it without removal. Last in, first out (LIFO) means only the most recent unmatched push is available, even if a much older item has higher priority."),
            ("A count is also the next free index", "For capacity C, keep 0 ≤ n ≤ C. Live elements occupy a[0] through a[n−1], with the top at n−1 when n is positive. Start with n = 0. After a pop the obsolete bytes may remain in memory, but the smaller count makes them inaccessible through the stack."),
            ("Make failure unambiguous", "A push at n = C would write past the buffer. A pop at n = 0 would underflow an unsigned index. Check before changing n. Return a success flag separately so that every int, including −1, can be a valid value. The caller supplies a valid stack and output pointer."),
            ("What constant time buys", "Each successful operation reads or writes a fixed number of locations, so the time is Θ(1). Reserving C slots costs Θ(C) space even for an empty history. A dynamically resized stack occasionally copies the live range, changing the worst-case cost of push."),
        ],
        """#include <stdbool.h>
#include <stddef.h>
enum { CAP = 32 };
typedef struct { int a[CAP]; size_t n; } Stack;

bool push(Stack *s, int x) {
    if (s->n == CAP) return false;
    s->a[s->n++] = x;
    return true;
}

bool pop(Stack *s, int *out) {
    if (!s->n) return false;
    *out = s->a[--s->n];
    return true;
}
// Start with Stack history = {0};""",
        ("A stack has capacity three. Push 8, push 4, pop, push 6, push 1 and try to push 9. Predict both the returned value and the final top.", [
            "The first two pushes fill indices 0 and 1. The count is 2, so the pop reads a[1] = 4 and lowers the count to 1.",
            "Push 6 reuses index 1. Push 1 fills index 2. The live range now contains 8, 6, 1 from bottom to top.",
            "The count equals capacity. Reject 9 before writing anything. The final top remains 1.",
        ]),
        ("Track an Undo history. Which slot does the next edit reuse?", [
            (["—", "—", "—"], [0], "With n = 0 the next free slot is index 0."),
            (["Paste", "—", "—"], [0], "Paste occupies the bottom of the stack. The count rises to 1."),
            (["Paste", "Delete", "—"], [1], "Record the deletion at index 1."),
            (["Paste", "Delete", "Style"], [2], "The most recent record is Style. The buffer is full."),
            (["Paste", "Delete", "—"], [2], "Undo pops Style. Index 2 is outside the live range again."),
            (["Paste", "Delete", "Indent"], [2], "Indent reuses index 2. The earlier two records stay in place."),
        ]),
        [
            ("An empty stack receives push(9), push(0), peek(), pop(). What is left?", "Peek and pop both report 0. Only pop changes the count, so 9 remains at the top."),
            ("With capacity two, run push(3), push(5), push(7), pop(), pop(), pop(). Which operations fail?", "The third push fails because n = 2. Two pops return 5 then 3. The final pop reports underflow and leaves n = 0."),
            ("Can a single stack accept 1, 2, 3 in that order and output 3, 1, 2, with pushes and pops interleaved?", "No. To emit 3 first, all three inputs must have been pushed. After popping 3, item 2 blocks access to 1. The only possible remaining output is 2, 1."),
        ],
    ),
    L(
        "Linked stacks and ownership",
        "A parser opens nested scopes without knowing the maximum nesting depth. Give each open scope its own node and release that node as soon as its scope closes.",
        [
            ("One owning link", "The top pointer owns the first node of a chain. Each node points to the next older item, and NULL ends the chain. A stack with no nodes has top = NULL. Pushing at the head and popping from the head avoid a scan for the predecessor of a tail node."),
            ("Acquire before publishing", "Allocate a node and check for failure before touching the old top. Fill its value and next link first. Only then publish the new top. A function that updates the caller’s pointer takes its address, so a Node ** parameter represents the slot to change."),
            ("Unlink before releasing", "Save the current node and value, then advance top while the node is still alive. After free, even reading its next field is invalid. A final loop of pops releases any unfinished history. If a node owns a separate allocation, establish who releases that object as well."),
            ("Space and locality", "With n items the chain needs n payloads and n links, plus padding and allocator overhead. Each operation performs Θ(1) pointer changes, with allocation cost dependent on the allocator. An array often uses fewer bytes per item and has better spatial locality."),
        ],
        """#include <stdbool.h>
#include <stdlib.h>
typedef struct Node { int value; struct Node *next; } Node;

bool push(Node **top, int x) {
    Node *p = malloc(sizeof *p);
    if (!p) return false;
    *p = (Node){x, *top};
    *top = p;
    return true;
}

bool pop(Node **top, int *out) {
    Node *old = *top;
    if (!old) return false;
    *out = old->value;
    *top = old->next;
    free(old);
    return true;
}""",
        ("A parser reads the delimiters { [ ] }. Use a linked stack to validate the nesting and identify when each allocation can be released.", [
            "Push a node for { whose next is NULL. The following [ becomes a new head pointing to {.",
            "At ] the top contains [. The pair matches, so advance top to { and free the [ node.",
            "At } the remaining opener matches. Pop it, free it and observe top = NULL. All closing symbols matched and no opener remains.",
            "A closing delimiter with no matching top would end validation early. Clean up any nodes still owned by the stack on that path.",
        ]),
        ("Follow the top pointer while two nodes are allocated and released.", [
            (["top", "NULL"], [0, 1], "An empty stack owns no allocations."),
            (["new A", "NULL"], [0], "Allocate A with value 12. Store the old top, NULL, as its next link."),
            (["top", "A 12", "NULL"], [0, 1], "Publish A as the first live node."),
            (["top", "B 30", "A 12", "NULL"], [1, 2], "A second allocation B points to A. Publish B as the new top."),
            (["old B", "top", "A 12", "NULL"], [0, 2], "Read 30 and move top to A. B is detached but still allocated."),
            (["top", "A 12", "NULL"], [1], "Free B. Only A is reachable from top."),
            (["top", "NULL"], [1], "Pop 12 and release A. The owner is empty again."),
        ]),
        [
            ("A stack holds 7 above 2. A push of 9 cannot allocate memory. What must the next pop return?", "It must return 7. Allocation failure is reported before publishing a head, so both earlier nodes are still linked."),
            ("Why is free(*top) followed by *top = (*top)->next unsafe?", "The second statement reads through a pointer whose allocation has ended. Save the old pointer, copy its next link into the owning slot, then release the old node."),
            ("A node occupies 16 bytes and an array slot 4 bytes. Compare 80 live nodes with a 256-slot buffer, ignoring allocator metadata.", "The chain takes 80 × 16 = 1,280 bytes, plus the top pointer. The array reserves 256 × 4 = 1,024 bytes, plus the count. The chain exceeds the array’s payload storage once it holds more than 64 nodes."),
        ],
    ),
    L(
        "Infix to postfix",
        "A calculator reads 8 − 2 × 3. Emitting each operator immediately would perform subtraction too early. Use a stack to delay operators until their right operands are complete.",
        [
            ("Tokenize before rearranging", "Read complete operands such as 125 or rate as single tokens. Infix places a binary operator between its operands. Postfix places it after both operands, which removes the need for parentheses during evaluation. Here all operators are binary, and ^ denotes mathematical exponentiation. In C the ^ operator means bitwise XOR."),
            ("When to pop an operator", "Output an operand immediately. For an incoming operator, first emit stacked operators of higher precedence. At equal precedence also pop if the incoming operator associates to the left. Push the new operator after those pops. For right-associative powers, leave an equal power on the stack."),
            ("Parentheses make a boundary", "Push an opening parenthesis as a barrier. At a closing parenthesis emit operators up to the opening one and discard the pair. If there is no opening partner, reject the input. At the end drain the stack and reject any surviving parenthesis. A separate expected-token check catches missing operands or adjacent values."),
            ("Linear work", "Each of n tokens is read once. Every stacked token is pushed once and popped at most once, even if a single incoming operator causes many pops. Conversion takes Θ(n) time and O(n) auxiliary stack space."),
        ],
        """// Called only for supported binary operators.
int precedence(char op) {
    if (op == '^') return 3;
    if (op == '*' || op == '/') return 2;
    return 1; // + or -
}

int should_emit(char top, char incoming) {
    if (top == '(') return 0;
    int a = precedence(top), b = precedence(incoming);
    return a > b || (a == b && incoming != '^');
}""",
        ("Convert (A + B) × C − D / E to postfix, using * for multiplication.", [
            "The closing parenthesis forces + to the output after A and B. The output is A B + and the operator stack is empty.",
            "Push *, emit C and meet −. Multiplication binds more tightly, so emit * before stacking −.",
            "Emit D. Push / above − because division has higher precedence. Emit E.",
            "Drain / followed by −. The postfix sequence is A B + C * D E / −.",
        ]),
        ("Convert 8 − 2 × 3. The rightmost operator in the stack cell is the top.", [
            (["8", "out 8", "ops ∅"], [1], "Emit the first operand."),
            (["−", "out 8", "ops −"], [2], "No earlier operator competes with the minus sign."),
            (["2", "out 8 2", "ops −"], [1], "Emit 2 without disturbing the waiting subtraction."),
            (["×", "out 8 2", "ops − ×"], [2], "Multiplication binds more tightly, so push it above subtraction."),
            (["3", "out 8 2 3", "ops − ×"], [1], "Emit the last operand."),
            (["end", "8 2 3 ×", "ops −"], [1, 2], "Pop multiplication first. Its operands are 2 and 3."),
            (["end", "8 2 3 × −", "ops ∅"], [1], "Pop subtraction. The expression evaluates to 8 − 6 = 2."),
        ]),
        [
            ("Convert A + B * C to postfix.", "Emit A, B and C while + waits below *. Drain * and then + to obtain A B C * +."),
            ("Compare the postfix forms of X − Y − Z and X − (Y − Z).", "Left association emits the first subtraction before Z, giving X Y − Z −. The parentheses in the second expression delay the outer subtraction, giving X Y Z − −."),
            ("A converter pops on every equal precedence. What error does that cause for 2 ^ 3 ^ 2?", "It emits 2 3 ^ 2 ^ and computes 8² = 64. Equal powers must stay stacked so the output is 2 3 2 ^ ^ and the value is 2⁹ = 512."),
        ],
    ),
    L(
        "Prefix notation and expression evaluation",
        "A formula engine must evaluate 18 / (5 − 2) without changing the order of the operands. Prefix and postfix notation both permit one stack, but the scan directions differ.",
        [
            ("Build prefix from infix", "Use precedence and parentheses to group the infix expression. A leaf contributes its operand. For each binary group, write its operator followed by the prefix forms of the left and right groups. Equivalently, convert to postfix first, then combine two stacked expression fragments at every operator. Keep the left fragment before the right one."),
            ("Postfix runs left to right", "Push each value. For a binary operator pop the right value first, then the left, and push left op right. After any valid prefix of this scan the stack represents the completed subexpressions still needed by later operators."),
            ("Prefix runs right to left", "Scan from the end. At an operator the first pop is now the left operand and the second is the right. Reject a binary operation with fewer than two values, any invalid token or a final count other than one. Check division by zero and arithmetic range before computing."),
            ("Cost and representation", "With constant-time arithmetic, evaluation costs Θ(n) time and O(n) stack space. Concatenating increasingly long strings while converting may copy Θ(n²) characters. Building operator nodes and then walking the expression tree avoids that repeated copying."),
        ],
        """// Evaluate one postfix division in an int stack.
#include <limits.h>
#include <stddef.h>
int divide_top(int a[], size_t *n) {
    if (*n < 2) return 0;
    int left = a[*n - 2], right = a[*n - 1];
    if (!right || (left == INT_MIN && right == -1))
        return 0;
    a[*n - 2] = left / right;
    --*n;
    return 1;
}""",
        ("Convert (9 − 3) × (8 + 2) to prefix via postfix, then evaluate the prefix expression.", [
            "Postfix for the two groups is 9 3 − and 8 2 +. The complete postfix form is 9 3 − 8 2 + ×.",
            "At − combine the fragments 9 and 3 into − 9 3. At + combine 8 and 2 into + 8 2. The final × combines them as × − 9 3 + 8 2.",
            "Scan this prefix form from the right. Push 2 then 8 and add to obtain 10. Push 3 then 9 and subtract to obtain 6.",
            "Multiply the first pop 6 by the second pop 10. Exactly one value remains, 60.",
        ]),
        ("Evaluate / 18 − 5 2 by scanning from the right. Stack top is at the right.", [
            (["2"], [0], "Push the rightmost operand, 2."),
            (["2", "5"], [1], "Push 5 above 2."),
            (["3"], [0], "The first pop is 5. Subtract the second pop, 2, to obtain 3."),
            (["3", "18"], [1], "Push 18. The denominator is already below it."),
            (["6"], [0], "Pop 18 then 3. The final division yields 6 and consumes the whole expression."),
        ]),
        [
            ("Evaluate the postfix input 20 4 / 3 −.", "The division pops 4 then 20, giving 20 / 4 = 5. Subtract 3 from 5 to get 2."),
            ("Give prefix and postfix for A / (B + C) − D.", "The root is subtraction with a quotient on its left. Prefix is − / A + B C D. Postfix is A B C + / D −."),
            ("Diagnose each postfix stream independently. Try 7 +, then 7 8, then 9 3 3 − /.", "The first lacks a second operand at +. The second leaves two values instead of one. The third has valid structure but subtraction gives a zero divisor, so evaluation must report an arithmetic error."),
        ],
    ),
    L(
        "Array and linked queues",
        "A print service must preserve the order in which documents arrive. Compare how an array and a chain of nodes keep the next document accessible while new work joins at the other end.",
        [
            ("First in, first out", "Enqueue appends at the rear, dequeue removes from the front, and front or peek inspects the oldest item. A queue preserves arrival order among outstanding requests. A dequeue from an empty queue must report failure without reading a slot."),
            ("A linear array", "Keep the live region in the half-open interval [front, rear). Enqueue writes a[rear] and advances rear. Dequeue reads a[front] and advances front. Both operations are constant time until rear reaches capacity. Moving the remaining items back to index zero costs Θ(n), which motivates wrapping the indices."),
            ("Two links for a linked queue", "Keep pointers to the first and last nodes. For the first insertion both refer to the new node. For subsequent insertions attach through the old rear and advance rear. On the last removal clear both pointers. Otherwise rear could point to a freed node."),
            ("Storage trade-off", "A linked queue does Θ(1) pointer work per operation and uses Θ(n) node storage. Allocation can fail, so initialize a new node before changing the queue. A fixed array needs no per-request allocation and is often preferable when the maximum backlog is known."),
        ],
        """#include <stdlib.h>
typedef struct Node { int x; struct Node *next; } Node;
typedef struct { Node *first, *last; } Queue;

int enqueue(Queue *q, int x) {
    Node *p = malloc(sizeof *p);
    if (!p) return 0;
    *p = (Node){x, NULL};
    if (q->last) q->last->next = p;
    else q->first = p;
    q->last = p;
    return 1;
}

int dequeue(Queue *q, int *out) {
    Node *p = q->first;
    if (!p) return 0;
    *out = p->x;
    q->first = p->next;
    if (!q->first) q->last = NULL;
    free(p);
    return 1;
}""",
        ("In a four-slot linear queue, enqueue A, B, C, remove A and B, then enqueue D. Can E join without moving elements or wrapping?", [
            "After the initial arrivals front = 0 and rear = 3. The live interval contains three jobs.",
            "Two removals move front to 2. C stays at index 2. D then occupies index 3 and rear reaches 4.",
            "There are two free slots at indices 0 and 1, but the linear write cursor has reached the end. Compact the two live jobs, switch to a ring, or report that this representation cannot append.",
        ]),
        ("Follow both endpoint pointers across the empty and singleton states.", [
            (["first ∅", "last ∅"], [0, 1], "Both pointers start at NULL."),
            (["first A", "A", "last A"], [0, 2], "The first enqueue gives both pointers the same target."),
            (["first A", "A", "B", "last B"], [2, 3], "Link B after A and move the rear to B."),
            (["first B", "B", "last B"], [0, 2], "Dequeue A. The sole remaining node is both first and last."),
            (["first ∅", "last ∅"], [0, 1], "Remove B and clear the rear as well as the front."),
            (["first C", "C", "last C"], [1], "The next insertion takes the empty-queue branch safely."),
        ]),
        [
            ("Enqueue 5 and 1, dequeue once, enqueue 4 and peek. What does peek report?", "The removal consumed 5. The live order is 1, 4, so peek returns 1 without removing it."),
            ("A singly linked queue stores only its front pointer. What is the cost of appending n jobs to an empty queue?", "At length k the last node takes Θ(k) work to find. Summing over the growing queue gives Θ(n²) total. A rear pointer reduces the total pointer work to Θ(n)."),
            ("An implementation clears first on the last removal but leaves last unchanged. Describe a failing next operation.", "An enqueue may take the nonempty branch and write last->next through a dangling pointer. This is undefined behavior in C. Maintain the invariant that first and last are both NULL exactly when the queue is empty."),
        ],
    ),
    L(
        "Circular queues",
        "A sensor streams readings into four fixed slots. After the consumer takes two readings, the producer should be able to reuse those slots without moving any outstanding reading.",
        [
            ("Logical order is independent of slot order", "For positive capacity C, keep the index f of the front item and the number n of live items. Logical position i lives in physical slot (f + i) mod C for 0 ≤ i < n. Adding one to index C−1 wraps around to index 0."),
            ("Use a count to resolve ambiguity", "The next write position is (f + n) mod C. It equals f both when n = 0 and when n = C. Check the count before accessing storage. Another design always leaves one slot vacant so that equal cursors can mean empty, at the cost of one usable slot."),
            ("Preserve the unread region", "Enqueue writes the next free position and increments n. Dequeue reads slot f, advances f modulo C and decrements n. Neither operation shifts items. Both run in Θ(1) time. On a full ring, rejecting a write and overwriting the oldest reading are different contracts. The example rejects it."),
        ],
        """#include <stddef.h>
enum { C = 4 };
typedef struct { int a[C]; size_t f, n; } Ring;

int put(Ring *q, int x) {
    if (q->n == C) return 0;
    q->a[(q->f + q->n) % C] = x;
    ++q->n;
    return 1;
}

int take(Ring *q, int *out) {
    if (q->n == 0) return 0;
    *out = q->a[q->f];
    q->f = (q->f + 1) % C;
    --q->n;
    return 1;
}""",
        ("A ring of size five has f = 4 and n = 3. In FIFO order its items are 11, 12, 13. Dequeue once and enqueue 14 and 15.", [
            "The three occupied indices are 4, 0 and 1. Dequeue reads 11 and advances f to (4 + 1) mod 5 = 0. Now n = 2.",
            "The next write is (0 + 2) mod 5 = 2. Store 14 and raise n to 3.",
            "Store 15 at index 3. With f = 0 and n = 4 the logical order is 12, 13, 14, 15. Slot 4 is free.",
        ]),
        ("The cells stay in physical order 0 to 3. Predict the next write index.", [
            (["A", "B", "C", "—"], [0], "The front is A at slot 0. Three readings are live."),
            (["—", "B", "C", "—"], [1], "Consume A. Front advances to slot 1."),
            (["—", "—", "C", "—"], [2], "Consume B. Only C remains."),
            (["—", "—", "C", "D"], [3], "Write D at (2 + 1) mod 4 = 3."),
            (["E", "—", "C", "D"], [0], "Write E at (2 + 2) mod 4 = 0. C is still oldest."),
            (["E", "F", "C", "D"], [1, 2], "F fills the last slot. Read from slot 2 to recover C, D, E, F."),
        ]),
        [
            ("For C = 8, f = 6 and n = 4, which indices are live?", "Starting at 6 and wrapping gives 6, 7, 0, 1. The next free index is 2."),
            ("A ring with C = 5 stores only front and next-write cursors and reserves one slot. What is its full test and usable capacity?", "The ring is full when (write + 1) mod 5 = front. At most four items are stored. Adding a count or full flag would allow five."),
            ("Prove that a successful dequeue leaves every remaining item at its correct physical index.", "Old logical position i + 1 occupied (f + i + 1) mod C. New front f′ = (f + 1) mod C places new position i at (f′ + i) mod C, the same index. No copy is necessary."),
        ],
    ),
    L(
        "Deques and restricted variants",
        "A task runner adds ordinary work at the back and urgent work at the front. It may also cancel the newest ordinary request. Which operations does this policy require?",
        [
            ("Two accessible ends", "A double-ended queue, pronounced deck, supports push-front, push-back, pop-front and pop-back. Using only the back for both operations gives a stack. Pushing at the back and popping at the front gives a queue. Arbitrary middle removal is a separate operation."),
            ("Name restrictions by the operation", "An input-restricted deque accepts insertion at only one designated end and allows removal at either. An output-restricted deque accepts insertion at either end and allows removal at only one. Specify which end is fixed. Names alone do not settle that convention."),
            ("Move the correct cursor", "In a counted ring, push-front first moves f one slot backward modulo C. Pop-back reads (f + n − 1) mod C before reducing n. Check empty or full first. When f is an unsigned index, use a branch at zero to avoid an unintended wrap at the integer limit."),
            ("Choose a representation", "A ring or a doubly linked list with both endpoints gives Θ(1) work at either end. A singly linked list with a tail pointer still needs the predecessor to pop its tail. Finding that predecessor takes Θ(n) in the worst case."),
        ],
        """#include <stddef.h>
enum { C = 6 };
typedef struct { int a[C]; size_t f, n; } Deque;

int push_front(Deque *d, int x) {
    if (d->n == C) return 0;
    d->f = d->f ? d->f - 1 : C - 1;
    d->a[d->f] = x;
    ++d->n;
    return 1;
}

int pop_back(Deque *d, int *out) {
    if (!d->n) return 0;
    *out = d->a[(d->f + d->n - 1) % C];
    --d->n;
    return 1;
}""",
        ("A six-slot deque starts at f = 0 with A, B, C. Push U at the front, cancel C at the back, then push V at the front.", [
            "Move f from 0 to 5 and place U there. The logical order is U, A, B, C with n = 4.",
            "Pop-back uses (5 + 4 − 1) mod 6 = 2, which contains C. The front remains 5 and n becomes 3.",
            "Move f to 4 for V. The deque now reads V, U, A, B. The policy uses both insertion ends and both removal ends if normal service also removes from the front.",
        ]),
        ("Read from front to back. Which requests can an output-restricted deque handle?", [
            (["A"], [0], "Append ordinary request A at the back."),
            (["A", "B"], [1], "Append B at the same end."),
            (["U", "A", "B"], [0], "Prepend urgent request U. Insertion at both ends is allowed."),
            (["A", "B"], [0], "Serve U at the front. A becomes the next request."),
            (["A", "B"], [1], "Cancelling B requires pop-back. A deque restricted to front output must reject this operation."),
            (["A"], [0], "With an unrestricted deque, pop-back removes B and leaves A."),
        ]),
        [
            ("Can an input-restricted deque with insertion only at the back behave like a stack?", "Yes. Insert and remove at the back. Its extra ability to remove at the front is unnecessary for this stack."),
            ("For C = 7, f = 1 and n = 4, compute the new front after two push-front operations and the current back index.", "The front moves to 0 then 6. With n = 6 the back index is (6 + 6 − 1) mod 7 = 4. The original back item stays in place."),
            ("Maintain a sliding maximum by storing candidate indices in decreasing value order. Why are two removal ends useful?", "Remove expired indices from the front. Before appending a new index, remove smaller or equal values from the back because the newer value lasts longer. The front gives the maximum. Each index enters and leaves at most once, so the whole scan is O(n)."),
        ],
    ),
    L(
        "Priority queues",
        "An incident desk serves the most urgent open ticket first. Tickets with equal urgency should keep their arrival order. A numerical priority alone cannot represent both rules.",
        [
            ("Define the comparison", "A minimum priority queue offers insert, peek-min and extract-min. Here smaller priority numbers mean greater urgency. Compare tickets first by priority and then by a unique increasing arrival sequence. This makes equal priorities stable even when the underlying container rearranges records."),
            ("Pay on insertion or extraction", "With an unsorted array and spare capacity, insertion takes Θ(1) and finding the minimum scans Θ(n) items. Sorting the array so that the minimum is at the end gives Θ(1) removal but Θ(n) worst-case insertion. A binary heap offers O(log n) insertion and extraction with Θ(1) peek."),
            ("Protect the order", "If two entries have identical priorities, subtracting one priority from another can still be a poor comparison technique because other inputs may overflow a signed int. Compare fields directly. Ensure arrival numbers do not wrap while earlier tickets remain active. When a queued priority changes, restore the ordering invariant of the chosen representation."),
            ("Fairness is a policy", "A steady stream of urgent work can starve low-priority requests. An aging policy raises the effective urgency of waiting requests. A stable tie-breaker protects requests with equal priority, but by itself cannot prevent starvation across priorities."),
        ],
        """#include <stddef.h>
typedef struct { int priority; unsigned long seq; } Job;

int earlier(Job a, Job b) {
    return a.priority < b.priority ||
        (a.priority == b.priority && a.seq < b.seq);
}

// Unsorted storage. Keep out separate from a.
int extract_min(Job a[], size_t *n, Job *out) {
    if (!*n) return 0;
    size_t best = 0;
    for (size_t i = 1; i < *n; ++i)
        if (earlier(a[i], a[best])) best = i;
    *out = a[best];
    a[best] = a[--*n];
    return 1;
}""",
        ("Tickets A, B, C, D arrive with priorities 4, 1, 1, 3. Extract twice, insert E with priority 2, then drain the queue.", [
            "The comparison keys are (4,1), (1,2), (1,3) and (3,4). The priority tie between B and C is broken by smaller arrival number.",
            "Extract B then C. At this point D precedes A because 3 < 4.",
            "E arrives with key (2,5). Its priority outranks both remaining tickets, so the complete service order is B, C, E, D, A.",
        ]),
        ("Scan an unsorted ticket array. Each label gives ticket and priority.", [
            (["A·4", "B·1", "C·1", "D·3"], [0], "Start with A as the candidate."),
            (["A·4", "B·1", "C·1", "D·3"], [1], "B has a smaller priority number, so B becomes best."),
            (["A·4", "B·1", "C·1", "D·3"], [1, 2], "C ties B but arrived later. Keep B."),
            (["A·4", "B·1", "C·1", "D·3"], [1, 3], "D cannot beat B. The scan is complete."),
            (["A·4", "D·3", "C·1"], [1], "Return B and fill the hole with the old last item D."),
            (["A·4", "D·3", "C·1"], [2], "C wins the next scan despite now occupying the last slot."),
        ]),
        [
            ("A max-priority queue receives X with priority 5, Y with 8 and Z with 6. Who leaves first?", "Y leaves first because a maximum priority queue chooses the largest key. The minimum convention of the example would have chosen X."),
            ("An unsorted queue holds n distinct jobs. How many comparisons are needed to extract all of them by scanning?", "The successive scans use n−1, n−2, …, 0 comparisons, totaling n(n−1)/2. Moving the last item into the hole does not change that count."),
            ("If equal-priority tickets A, B, C arrive in that order, why can swapping the last item into the first hole break FIFO without sequence numbers?", "After removing A, the physical order becomes C, B. A scan that chooses the first equal ticket serves C next. Comparing original arrival numbers selects B before C despite the swap."),
        ],
    ),
    L(
        "Job scheduling with queues",
        "A long computation and two short jobs become ready together. Compare a queue that lets every job finish its entire burst with one that gives each job a bounded turn.",
        [
            ("First come, first served", "A ready queue holds jobs that can run. In non-preemptive first come, first served (FCFS), remove the oldest job and run it until completion or blocking. This is simple, but a long job at the head can delay every short job behind it."),
            ("Round robin", "Choose a positive time quantum q. Dispatch the front job for the smaller of q and its remaining burst. If work remains, rejoin the rear. Enqueue arrivals as they occur. For the examples, arrivals exactly at a slice boundary enter before the expired job is requeued."),
            ("Measure the right quantity", "Turnaround equals completion time minus arrival time. For a single CPU burst with no blocking, waiting equals turnaround minus service time. Response time is the first dispatch time minus arrival time. A short first response can coexist with a much longer wait for completion."),
            ("Account for overhead", "With bursts bᵢ and no blocking, round robin uses the sum of ⌈bᵢ/q⌉ dispatches. Smaller quanta tend to improve responsiveness but may multiply context-switch costs. A quantum at least as long as every remaining burst reduces the policy to FCFS for these jobs."),
        ],
        """// One dispatch for a ready job with a positive burst.
// The caller requeues it only if work remains.
unsigned run_slice(unsigned *remaining, unsigned q) {
    if (!q || !*remaining) return 0;
    unsigned used = *remaining < q ? *remaining : q;
    *remaining -= used;
    return used;
}""",
        ("A, B and C arrive at time 0 in that order with bursts 5, 3 and 1. Compare FCFS and round robin with q = 2. Ignore switching cost.", [
            "FCFS completes A at 5, B at 8 and C at 9. Their waiting times are 0, 5 and 8, averaging 13/3.",
            "Round robin runs A for 2, B for 2, C for 1, A for 2, B for 1 and A for 1. Completion times for A, B, C are 9, 8, 5.",
            "Subtract bursts to obtain round-robin waits 4, 5 and 4, again averaging 13/3. The average hides a real difference for C.",
            "C first runs at time 4 under round robin and time 8 under FCFS. Its response improves by four time units.",
        ]),
        ("Follow the ready queue with quantum 2. Each number is remaining service time.", [
            (["A·5", "B·3", "C·1"], [0], "At time 0, A is first in line."),
            (["B·3", "C·1", "A·3"], [2], "At time 2, A has used its slice and rejoins at the rear."),
            (["C·1", "A·3", "B·1"], [2], "At time 4, B has one unit left. C is next."),
            (["A·3", "B·1"], [0], "At time 5, C has finished without using a full slice."),
            (["B·1", "A·1"], [1], "At time 7, A rejoins behind B."),
            (["A·1"], [0], "At time 8, B finishes. A needs only one more unit."),
            (["idle"], [0], "At time 9, A finishes and the ready queue is empty."),
        ]),
        [
            ("A job arrives at 3, starts at 7 and finishes at 13 after five units of CPU service. Find response, turnaround and waiting with no blocking.", "Response is 7 − 3 = 4. Turnaround is 13 − 3 = 10. Waiting is 10 − 5 = 5, which includes one unit after the first dispatch."),
            ("A has burst 4 at time 0. B has burst 1 and arrives at time 2. Under q = 2 and the stated boundary rule, when does B finish?", "At time 2 B enters before A is requeued. B runs from 2 to 3. Reversing the boundary rule would postpone B until time 4."),
            ("Bursts 7, 4 and 1 use q = 3. If each dispatch, including the first, costs 0.2 time units, how much time elapses with no idle periods?", "The jobs need 3 + 2 + 1 = 6 dispatches. Service is 12 and overhead is 6 × 0.2 = 1.2, giving 13.2 time units."),
        ],
    ),
    L(
        "Stacks for DFS and queues for BFS",
        "A campus map contains cycles and several paths to the same building. Which frontier should you use to find a minimum-hop route, and which one is better for exploring a branch to its end?",
        [
            ("The frontier determines the search", "Breadth-first search (BFS) removes the earliest discovered vertex from a queue. Neighbors of the source therefore precede vertices two edges away. Depth-first search (DFS) explores one unvisited neighbor immediately and returns when that branch is exhausted. Recursion keeps suspended calls on a stack."),
            ("Record discovery exactly once", "In BFS, mark the source before enqueueing it and mark each new neighbor at enqueue time. This gives each vertex at most one queue entry and a unique first parent. A DFS that must reproduce recursive order can store a vertex and its next-neighbor cursor in each explicit stack frame."),
            ("Distance and reachability", "In an unweighted graph, BFS first reaches each vertex at its minimum edge count. Setting distance[v] = distance[u] + 1 when discovering v from u captures that layer. DFS also finds reachable vertices, but its first route can be longer. Restart from unseen vertices to cover a disconnected undirected graph."),
            ("Bound the work", "With adjacency lists, a full traversal visits each vertex and scans every adjacency entry in Θ(V + E) time. The queue or recursion stack and the visited table use O(V) space. A matrix implementation scans V potential neighbors per visited vertex. The code assumes valid vertex indices, a zeroed seen array and room for V queue entries."),
        ],
        """// C99 adjacency matrix, n > 0 and start < n.
#include <stddef.h>
void bfs(size_t n, const int edge[n][n], size_t start,
         int seen[n], size_t queue[n]) {
    size_t head = 0, tail = 0;
    seen[start] = 1;
    queue[tail++] = start;
    while (head < tail) {
        size_t u = queue[head++];
        for (size_t v = 0; v < n; ++v) {
            if (!edge[u][v] || seen[v]) continue;
            seen[v] = 1;
            queue[tail++] = v;
        }
    }
}""",
        ("An undirected graph has edges AB, AC, BD, DE and CE. Start at A and examine neighbors alphabetically. Compare recursive DFS and BFS discovery orders.", [
            "DFS enters A, then B, D and E. From E the unvisited neighbor C is reached before returning. The discovery order is A, B, D, E, C.",
            "BFS enqueues B and C while processing A. B discovers D, then C discovers E. The order is A, B, C, D, E.",
            "The DFS discovery route to E is A–B–D–E, three edges. BFS records parent C for E and parent A for C, giving A–C–E in two edges.",
        ]),
        ("Trace the BFS queue from front to rear on the five-vertex graph.", [
            (["A"], [0], "Discover A at distance zero and enqueue it."),
            (["B", "C"], [0, 1], "Remove A. Mark both new neighbors at distance one."),
            (["C", "D"], [1], "B adds D at distance two. C keeps its earlier place."),
            (["D", "E"], [1], "C adds E at distance two and becomes its parent."),
            (["E"], [0], "D also touches E. E is already marked, so it stays in the queue only once."),
            (["empty"], [0], "E has no unseen neighbors. Every vertex reachable from A has been processed."),
        ]),
        [
            ("Which structure remembers the return point when recursive DFS visits a child?", "The call stack retains the parent frame, including where to resume its neighbor loop after the child returns."),
            ("Edges AB, AC, BD and CD form a diamond. What can happen if a BFS marks only when removing a vertex?", "B and C may both enqueue D before the first copy is removed. Marking D on its first enqueue prevents the duplicate and fixes its parent."),
            ("Edges S–T, S–U and U–T cost 9, 2 and 2 respectively. Why is the BFS route from S to T potentially misleading?", "BFS chooses the one-edge path S–T, which costs 9. The two-edge path through U costs 4. Use a weighted shortest-path method such as Dijkstra’s algorithm for these nonnegative weights."),
        ],
    ),
    # Unit IV
    L(
        "Tree terminology and binary tree shapes",
        "A directory contains subdirectories, each with a single parent. A decision tree adds another condition, since the two alternatives at each test have distinct left and right meanings. How do these constraints shape the structure?",
        [
            ("From paths to levels", "A tree is a connected acyclic undirected graph. Choosing a root gives each other node exactly one parent. Its children lead to disjoint subtrees. Siblings share a parent. A leaf has no children, and a node’s degree in a rooted tree is its number of children. A nonempty tree with n nodes has n−1 edges."),
            ("Count edges consistently", "Depth counts edges from the root. A node’s height counts edges on its longest downward path to a leaf. The root has depth 0, a leaf has height 0 and here an empty subtree has height −1. The height of a nonempty tree is the height of its root."),
            ("Three shape tests", "A binary tree gives each node at most one left and one right child. In a full binary tree every internal node has exactly two children. A complete tree fills each level before the next and packs the last level from the left. A perfect tree fills every level through the last."),
            ("What the height permits", "Level d has at most 2ᵈ nodes because every node has at most two children. Summing the levels gives n ≤ 2ʰ⁺¹ − 1 for height h. A chain needs only h + 1 nodes. A recursive height computation visits every node once, with a call stack proportional to the longest path."),
        ],
        """typedef struct Node {
    int key;
    struct Node *left, *right;
} Node;

// Height in edges, assuming it fits in int.
int height(const Node *t) {
    if (!t) return -1;
    int a = height(t->left), b = height(t->right);
    return 1 + (a > b ? a : b);
}""",
        ("A is the root. Its children are B and C. B has children D and E, and C has only a left child F. Classify this tree and count its leaves.", [
            "Level 0 contains A. Level 1 contains B and C. Level 2 contains D, E and F. There are six nodes, five edges and height two.",
            "D, E and F have no children, so there are three leaves. B has height one, while F has depth two.",
            "The only missing slot at level 2 is the rightmost one. The tree is complete. C has exactly one child, ruling out fullness, and the last level has a gap at the end, ruling out perfection.",
        ]),
        ("Fill a binary tree in level order. Observe when its shape is full, complete or perfect.", [
            (["A"], [0], "One root is a leaf. The height is zero and the tree is perfect."),
            (["A", "B", "—"], [1], "B is the left child. The tree is complete, but its root has only one child."),
            (["A", "B", "C"], [2], "Adding C makes both levels full. The tree is perfect again."),
            (["A", "B", "C", "D", "E"], [3, 4], "Give B two children. Every internal node has two children, but the leaves occur at two depths."),
            (["A", "B", "C", "D", "E", "F", "—"], [5], "C gains a left child. Six nodes occupy the first six level-order slots."),
            (["A", "B", "C", "D", "E", "F", "G"], [6], "G fills the final slot. Height two now holds its maximum of seven nodes."),
        ]),
        [
            ("A nonempty tree has 37 edges. How many nodes does it have?", "Every node except the root contributes one parent edge. Thus n − 1 = 37 and n = 38."),
            ("What are the minimum and maximum heights of a binary tree with 12 nodes?", "Height 2 holds at most 7 nodes, while height 3 holds 15, so the minimum is 3. A chain of 12 nodes has maximum height 11."),
            ("A full binary tree has 14 internal nodes. Prove its leaf count.", "Write I for internal nodes and L for leaves. Counting outgoing edges gives 2I. Counting parent edges gives I + L − 1. Equating the two yields L = I + 1 = 15."),
        ],
    ),
    L(
        "Four tree traversals",
        "An expression tree can print an operator before, between or after its operands. A fourth visit order groups nodes by their distance from the root. The same links support all four readings.",
        [
            ("One recursion, three visit points", "For a nonempty node, preorder visits the node before descending left and right. Inorder visits it between the two subtrees. Postorder visits it after both. In each case the empty subtree returns immediately. The visit may print, copy or evaluate the current node."),
            ("Choose the order to fit the dependency", "Preorder can create a parent before its children. Postorder lets an evaluator consume both subtree results or a destructor release children before their owner. Inorder lists keys in increasing order only when the tree also satisfies the binary search invariant. Expression printing may still require parentheses."),
            ("Level order uses a queue", "Enqueue the root if present. Repeatedly dequeue a node, visit it and append its existing left and right children in that order. Because every parent is removed before its children, each depth is visited before the next. For a tree with unique parent links a visited set is unnecessary."),
            ("Same visits, different memory", "All four traversals take Θ(n) time for constant work per visit. The recursive methods require O(h + 1) active calls on a nonempty tree of height h. Level order needs O(w) queue space for maximum level width w. A chain stresses recursion, while a broad last level stresses the queue."),
        ],
        """#include <stdio.h>
typedef struct Node {
    char key;
    struct Node *left, *right;
} Node;

enum Order { PRE, IN, POST };
void walk(const Node *p, enum Order order) {
    if (!p) return;
    if (order == PRE) putchar(p->key);
    walk(p->left, order);
    if (order == IN) putchar(p->key);
    walk(p->right, order);
    if (order == POST) putchar(p->key);
}""",
        ("A has children B and C. B has children D and E. C has only a right child F. List all four traversals from left to right.", [
            "Preorder prints A, then the complete B subtree B D E, then C F. The result is A B D E C F.",
            "Inorder places the root between D B E and C F. The result is D B E A C F.",
            "Postorder completes D E B and F C before A. The result is D E B F C A.",
            "Level order reads A, then B C, then D E F. The queue never contains a placeholder for the missing left child of C.",
        ]),
        ("Build the postorder output. Which node can be emitted only after both subtrees finish?", [
            (["D"], [0], "Descend A to B to D. D has no children, so emit D."),
            (["D", "E"], [1], "Visit B’s right leaf E."),
            (["D", "E", "B"], [2], "Both child calls of B have returned. Emit B."),
            (["D", "E", "B", "F"], [3], "Move to C. Its left link is empty, then its right leaf F is emitted."),
            (["D", "E", "B", "F", "C"], [4], "The two calls under C are complete. Emit C."),
            (["D", "E", "B", "F", "C", "A"], [5], "Only now have both root subtrees completed. Emit A last."),
        ]),
        [
            ("A root × has left child + with leaves 2 and 3, and right leaf 4. Give preorder and postorder.", "Preorder is × + 2 3 4. Postorder is 2 3 + 4 ×. Both describe (2 + 3) × 4 = 20."),
            ("Distinct keys give preorder M F B H T and inorder B F H M T. Identify both children of M.", "Preorder fixes M as root. Its inorder split gives left keys B F H and right key T. F begins the left preorder segment, so the children are F and T."),
            ("Can preorder and postorder alone uniquely determine every binary tree with distinct keys?", "No. A root A with a single left child B and a root A with a single right child B both give preorder A B and postorder B A. The side of the only child is lost."),
        ],
    ),
    L(
        "Threaded binary trees",
        "A traversal pauses at a leaf with no right child. A normal recursive walk would return to an ancestor. A threaded tree can store a route to that successor in the otherwise unused right link.",
        [
            ("Reuse missing links", "A nonempty binary tree with n nodes has 2n child slots and n−1 actual child edges, leaving n+1 null slots. In a right-threaded tree, a missing right child can hold the inorder successor. A flag distinguishes this thread from a real edge. Here the final successor is NULL."),
            ("Find the next node", "Start at the leftmost node. If the current right pointer is a thread, follow it once. Otherwise enter the real right subtree and follow left children to its minimum. In a double-threaded tree a missing left link can similarly name the predecessor, and left descents must also inspect the left tag."),
            ("Traversal cost and maintenance", "A single successor lookup can descend O(h) links. Across a complete inorder walk each downward edge and each used thread is followed at most once, giving Θ(n) time with O(1) auxiliary storage. Insertions and deletions must repair any affected successor links and their tags."),
            ("Do not treat a thread as a child", "A generic recursive traversal that follows all non-null pointers may revisit an ancestor indefinitely. A destructor must follow genuine child links only. The C example assumes left links are ordinary child pointers and tests the right-hand tag before deciding how to advance."),
        ],
        """#include <stdbool.h>
#include <stddef.h>
typedef struct Node {
    int key;
    struct Node *left, *right;
    bool thread;
} Node;

Node *first(Node *p) {
    while (p && p->left) p = p->left;
    return p;
}

Node *successor(Node *p) {
    if (!p || p->thread) return p ? p->right : NULL;
    return first(p->right);
}""",
        ("Root 20 has left child 10 and right child 40. The only child of 40 is its left child 30. Find the successor of each node.", [
            "The leftmost node is 10. Its missing right child becomes a thread to 20.",
            "Node 20 has a real right child 40. Descending to the leftmost node of that subtree yields 30, so 40 is not the immediate successor of 20.",
            "Node 30 threads to 40. The final node 40 threads to NULL. The walk yields 10, 20, 30, 40.",
        ]),
        ("Watch a right-threaded inorder cursor alternate between threads and real edges.", [
            (["10", "20", "30", "40"], [0], "Start at the leftmost node, 10."),
            (["10", "20", "30", "40"], [0, 1], "A tagged right link carries the cursor directly from 10 to 20."),
            (["10", "20", "30", "40"], [1, 3], "The right link from 20 is a child edge. Enter 40 without emitting it yet."),
            (["10", "20", "30", "40"], [2], "Descend left from 40 and emit 30."),
            (["10", "20", "30", "40"], [2, 3], "The thread at 30 leads to 40, which can now be emitted."),
            (["10", "20", "30", "40", "NULL"], [4], "The endpoint thread terminates the walk."),
        ]),
        [
            ("How many null child slots are available before threading a 15-node binary tree?", "There are 30 pointer slots and 14 child edges. The remaining 16 slots are null. A right-threaded tree uses only the eligible right slots."),
            ("A node with key 6 threads to 9. Insert 8 as the real right child of 6. Which right links change?", "Give 8 the old successor thread to 9. Replace the thread from 6 by a real child pointer to 8 and clear its thread flag. The order becomes 6, 8, 9."),
            ("Why does a complete traversal take linear time if some successor operations take height-proportional time?", "Each long successor operation enters a previously unvisited right subtree and descends its left spine. No later successor descends those same edges again. Charging each edge once and each direct thread once gives Θ(n)."),
        ],
    ),
    L(
        "BST search, insertion and deletion",
        "An index stores distinct roll numbers and must answer both exact queries and ordered listings. A binary search tree makes every comparison rule out an entire subtree.",
        [
            ("Ranges propagate to descendants", "For each node, all keys in the left subtree are smaller and all keys in the right subtree are larger. These are global range constraints. Here duplicate insertions are rejected. A successful inorder listing is strictly increasing."),
            ("Find the right slot", "Compare the target with the current key and follow the appropriate child until a match or a null link. To insert at a null link, allocate and initialize a leaf before publishing it. A pointer to the incoming link can update a child or the root without separate root cases."),
            ("Delete by degree", "A leaf can be replaced by NULL. A node with one child can be replaced by that child. For two children, copy the smallest record from the right subtree into the target, then remove that successor from its old position. It has no left child but may have a right child that must survive. Copy the whole associated record when keys carry data."),
            ("Height controls cost", "The search path bounds search, insertion and deletion by O(h + 1) time. A balanced shape gives logarithmic height. Increasing insertions into an ordinary empty BST make a right chain and can require Θ(n²) comparisons in total. The deletion below assumes separately allocated nodes with integer keys."),
        ],
        """#include <stdlib.h>
typedef struct Node {
    int key;
    struct Node *left, *right;
} Node;

int erase(Node **slot, int key) {
    while (*slot && (*slot)->key != key) {
        Node *p = *slot;
        slot = key < p->key ? &p->left : &p->right;
    }
    if (!*slot) return 0;
    Node *p = *slot;
    if (p->left && p->right) {
        slot = &p->right;
        while ((*slot)->left) slot = &(*slot)->left;
        p->key = (*slot)->key;
        p = *slot;
    }
    *slot = p->left ? p->left : p->right;
    free(p);
    return 1;
}""",
        ("Insert 50, 30, 80, 60, 90 and 65 into an empty BST. Delete 50. What happens to 65?", [
            "The root is 50. Its left child is 30 and right child is 80. Under 80, place 60 to the left and 90 to the right. Key 65 becomes the right child of 60.",
            "The root has two children. Its successor is the leftmost node of its right subtree. Follow 80 then 60 and copy 60 into the root.",
            "Remove the old successor by replacing the left link of 80 with the successor’s right child 65. Free only the detached node.",
            "The new inorder listing is 30, 60, 65, 80, 90. All survivors appear once.",
        ]),
        ("Find the successor before deleting the root. Cells show the current search path.", [
            (["50"], [0], "Key 50 is the target. Both subtrees are nonempty."),
            (["50", "80"], [1], "Take exactly one right edge to enter the set of larger keys."),
            (["50", "80", "60"], [2], "Follow the left edge. Node 60 has no left child, so it is the successor."),
            (["root 60", "80", "old 60", "65"], [0, 2], "Copy the successor key to the root. The duplicate lasts only during this update."),
            (["root 60", "80", "65"], [1, 2], "Reconnect 80’s left link to 65, then release the old successor."),
            (["30", "60", "65", "80", "90"], [1, 2], "Check the surviving keys in inorder. They are strictly increasing."),
        ]),
        [
            ("Search for 33 in the tree built from 40, 20, 60, 30 and 35. Which keys are compared?", "Visit 40, 20, 30 and 35, then reach the null left link of 35. A new 33 would occupy that link."),
            ("A root 10 has left child 5, and 5 has right child 12. Is this a BST?", "No. Although 12 exceeds its parent 5, it lies in the left subtree of 10 and must be below 10. A range-based validator catches the violation."),
            ("Can the predecessor replace a deleted key with two children? Describe the splice.", "Yes. Use the maximum node in the left subtree. It has no right child. Copy its record and replace its incoming link by its possible left child before freeing it. All other left keys remain smaller and all right keys larger."),
        ],
    ),
    L(
        "AVL insertion and rotations",
        "A student directory receives roll numbers in increasing order. An ordinary BST would grow a long right spine. An AVL tree detects local height differences and rotates the links while preserving sorted order.",
        [
            ("Measure balance at every node", "Use height −1 for an empty subtree and 0 for a leaf. The balance factor is height(left) − height(right). Every AVL node must have factor −1, 0 or +1. The fewest nodes at height h satisfy N(h) = 1 + N(h−1) + N(h−2), with N(−1) = 0 and N(0) = 1. This Fibonacci-like growth forces h = O(log n)."),
            ("Walk upward after insertion", "Insert as in a BST, then refresh heights from the new leaf toward the root. At the first unbalanced ancestor, inspect the heavy child. An LL path needs a right rotation. An RR path needs a left rotation. An LR path needs left at the child then right at the ancestor. RL uses right at the child then left at the ancestor."),
            ("Preserve the middle subtree", "For a right rotation at z, promote its left child y. The old right subtree of y contains keys between y and z, so it becomes the new left subtree of z. Attach z as the right child of y. Refresh the demoted node first, then the promoted node, and reconnect the returned root."),
            ("Why one repair works for insertion", "After the single or double rotation at the lowest unbalanced ancestor, that subtree regains its height from before insertion. Higher ancestors cannot become newly unbalanced. The update uses O(log n) path work and at most two elementary rotations, an attractive bound for an in-memory ordered index."),
        ],
        """typedef struct Node {
    int key, h;
    struct Node *left, *right;
} Node;

int height(Node *p) { return p ? p->h : -1; }
void refresh(Node *p) {
    int a = height(p->left), b = height(p->right);
    p->h = 1 + (a > b ? a : b);
}

// Requires a nonempty left child.
Node *rotate_right(Node *z) {
    Node *y = z->left;
    z->left = y->right;
    y->right = z;
    refresh(z);
    refresh(y);
    return y;
}""",
        ("Insert 30, 10 and 20 into an empty AVL tree. Why is a single right rotation insufficient?", [
            "After inserting 20, node 10 has a right child, while 30 has only a left subtree. Balance factors are −1 at 10 and +2 at 30. This is an LR case.",
            "A single right rotation at 30 would give root 10 with right child 30 and grandchild 20 on the inside. The height difference at 10 would still be two.",
            "Rotate left at 10 so that 20 becomes the left child of 30. Rotate right at 30, promoting 20 to the root.",
            "The children are 10 and 30. All factors are zero and inorder remains 10, 20, 30.",
        ]),
        ("Repair an LR insertion. Each cell names a node and its current role.", [
            (["root 30"], [0], "Insert 30 as a leaf of height zero."),
            (["root 30", "L 10"], [1], "Insert 10. The root balance is +1."),
            (["root 30", "L 10", "LR 20"], [0, 2], "Insert 20. The path bends left then right, and 30 reaches +2."),
            (["root 30", "L 20", "LL 10"], [1, 2], "Rotate left at 10. The inner bend becomes a straight left chain."),
            (["root 20", "L 10", "R 30"], [0, 2], "Rotate right at 30. Both child heights are zero."),
            (["10", "20", "30"], [1], "An inorder scan confirms the key order was preserved."),
        ]),
        [
            ("Insert 10, 20 and 30. Identify the case and new root.", "The first unbalanced ancestor is 10 on an RR path. Rotate left at 10. The new root is 20 with children 10 and 30."),
            ("For insertions 10, 30, 20, which two rotations are needed?", "The right child 30 is left-heavy, so this is RL. Rotate right at 30, then left at 10. The final root is 20."),
            ("What is the minimum number of nodes in an AVL tree of height 4?", "Starting with N(−1) = 0 and N(0) = 1, compute N(1) = 2, N(2) = 4, N(3) = 7 and N(4) = 12. Both child subtrees must meet the AVL bound recursively."),
        ],
    ),
    L(
        "AVL deletion and rebalancing",
        "Removing one record can make the untouched side of a tree too tall. After an AVL deletion, which ancestors need checking, and can a balanced child still be part of a rotation?",
        [
            ("Begin at the physical removal", "Apply ordinary BST deletion. For a two-child target, copying the successor’s key is only the first step. The height loss starts where the successor node is actually unlinked. Retain the full path to that slot or use recursive returns to update all affected ancestors."),
            ("Choose by the child’s balance", "Let balance be left height minus right height. At +2 rotate right if the left child’s factor is nonnegative. If it is negative, rotate left at the child before rotating right. At −2 rotate left for a nonpositive right child and use right then left for a positive right child."),
            ("Watch the zero case", "Deletion can expose a heavy child whose own balance is zero. A single rotation then restores AVL balance while keeping the subtree at its height from before the deletion. Once the repaired subtree has unchanged height, earlier ancestors see the same heights as before and can be skipped."),
            ("A repair can propagate", "Other cases can leave the repaired subtree one level shorter. Continue checking upward as long as the height decreases. With stored heights each local repair takes constant time and deletion takes O(log n), potentially involving repairs at multiple ancestors."),
        ],
        """// Decide which repair to perform from stored balances.
enum Fix { NONE, RIGHT, LEFT, LEFT_RIGHT, RIGHT_LEFT };

// b is the node balance. child is the heavy child balance.
enum Fix choose_fix(int b, int child) {
    if (b == 2)
        return child >= 0 ? RIGHT : LEFT_RIGHT;
    if (b == -2)
        return child <= 0 ? LEFT : RIGHT_LEFT;
    return NONE;
}""",
        ("Root 30 has children 20 and 40. Node 20 has leaves 10 and 25. Delete 40 and compare the subtree height before and after repair.", [
            "Initially the left height is 1 and the right height is 0. Root 30 has height 2 and balance +1.",
            "After removing 40, the right height is −1. The root balance is +2. Its heavy child 20 has balance 0 because 10 and 25 are both leaves.",
            "Rotate right at 30. The middle subtree 25 becomes the left child of 30. Root 20 now has children 10 and 30.",
            "Node 30 has height 1. Root 20 has height 2, identical to the original height. No height change propagates beyond this subtree.",
        ]),
        ("Follow the height changes during a deletion with a balanced heavy child.", [
            (["L h1", "30", "R h0"], [1], "The initial balance at 30 is 1 − 0 = +1."),
            (["L h1", "30", "R ∅"], [2], "Removing leaf 40 gives the right subtree height −1."),
            (["10", "20", "25"], [1], "The left child 20 has two leaves. Its balance is zero."),
            (["root 20", "L 10", "R 30", "RL 25"], [0, 3], "Rotate right. Transfer 25 to the left of 30 so the BST ordering survives."),
            (["10 h0", "30 h1", "20 h2"], [1, 2], "Refresh the demoted 30 before the promoted 20. Both balances are valid."),
        ]),
        [
            ("After deletion a node has left height 0 and right height 2. Its right child has balance −1. Choose the repair.", "The node balance is −2 and the right child leans right. A single left rotation promotes that child."),
            ("Root 8 has left leaf 4 and right child 14, whose only child is a left leaf 12. Delete 4. What is the new root?", "Node 8 becomes right-heavy with balance −2. Child 14 has balance +1, so rotate right at 14 and left at 8. Root 12 now has children 8 and 14."),
            ("An ancestor was left-heavy by one. Its right subtree shrinks by one after a lower repair. May the algorithm stop immediately?", "No. If its children previously had heights k + 1 and k, the new heights are k + 1 and k − 1. The ancestor’s balance is now +2 and another repair is required."),
        ],
    ),
    L(
        "Red-black trees",
        "An ordered map needs fast insertions, deletions and lookups even when keys arrive sorted. Instead of storing exact heights, a red-black tree enforces rules about colors along every path.",
        [
            ("Color invariants", "Use the BST order and regard each missing child as a black NIL leaf. Every real node is red or black. The root is black. A red node has only black children. All paths from any one node to descendant NIL leaves contain the same number of black nodes. This count uses a consistent endpoint convention."),
            ("Why paths stay short", "Define black-height to count black nodes below a node through NIL, excluding the node itself. A subtree of black-height b contains at least 2ᵇ − 1 real nodes. Red nodes cannot be consecutive, so a longest path has at most twice as many edges to NIL as the black-height. Thus height is O(log n), even if different subtrees have different heights."),
            ("Insert red, then repair", "A new red leaf preserves the existing black counts. If its parent is black the insertion is complete. A red parent and red uncle are recolored black while their parent becomes red. Continue from that grandparent. For a black uncle, rotate an inner bend into a straight line if necessary, then rotate the grandparent and recolor the promoted parent black and old grandparent red. Finish with a black root."),
            ("Deletion and black loss", "Deleting a red leaf changes no black count. A red replacement for a removed black node can be colored black. Otherwise one path can be short of a black node. Repair uses sibling colors, recoloring and rotations to move or remove the deficit. The routine below checks the color invariants of an already ordered tree rather than modifying it."),
        ],
        """#include <stdbool.h>
typedef struct Node {
    bool red;
    struct Node *left, *right;
} Node;

// Return black count INCLUDING this node and NIL,
// or -1 for an invalid subtree. Check the root separately.
int black_count(const Node *p) {
    if (!p) return 1;
    if (p->red && ((p->left && p->left->red) ||
                   (p->right && p->right->red))) return -1;
    int l = black_count(p->left);
    int r = black_count(p->right);
    if (l < 0 || l != r) return -1;
    return l + !p->red;
}

bool valid_colors(const Node *root) {
    return !root || (!root->red && black_count(root) > 0);
}""",
        ("Insert 10, 5, 15 and 1 into an empty red-black tree. Identify the conflict and repair it.", [
            "The first node 10 becomes a black root. Insert 5 and 15 as red children. Their parent is black and all paths have equal black counts.",
            "Insert 1 as a red left child of 5. The red edge between 5 and 1 violates the rule against adjacent red nodes. The uncle 15 is red.",
            "Recolor 5 and 15 black and 10 red. This moves the potential conflict up to the root. Restore root 10 to black.",
            "Each path from below 10 through NIL now contains either black 5 or black 15 and then a black NIL. The red node 1 adds no black count. No rotation is needed.",
        ]),
        ("Trace the insertion of 1. B marks black nodes and R marks red nodes.", [
            (["10B"], [0], "Start with a black root."),
            (["10B", "5R", "15R"], [1, 2], "The two red children have black NIL children."),
            (["10B", "5R", "15R", "1R"], [1, 3], "Insert 1 under 5. A red parent now has a red child."),
            (["10R", "5B", "15B", "1R"], [0, 1, 2], "The uncle is red. Recolor both children of 10 black and their parent red."),
            (["10B", "5B", "15B", "1R"], [0], "Blacken the root. Every root-to-NIL path gains the same final black contribution."),
        ]),
        [
            ("A black root has a red left leaf and no real right child. Is the coloring valid?", "Yes. Below the root, the left path passes a red node and a black NIL, while the right path reaches a black NIL directly. Both black counts are one."),
            ("What goes wrong if that red left leaf is colored black without any other change?", "The left path now contributes two black nodes below the root, versus one on the right. The equal-black-height property fails."),
            ("Insert keys 10, 5 and 1 in that order. Why does this case need a rotation?", "With 10 black and 5 red, the new red 1 has a red parent and black NIL uncle. The path is left-left. Promote 5 by rotating right at 10, color 5 black and 10 red. The two red leaves 1 and 10 now have a black parent."),
        ],
    ),
    L(
        "Multiway search and B-tree insertion",
        "A disk index may read a whole page to inspect one key. Keeping many sorted separators in a page lets a single read choose among many child pages and reduces the number of levels visited.",
        [
            ("One node, several intervals", "An internal multiway search node with k sorted keys has k + 1 child ranges. For keys 20 and 50, the ranges are below 20, strictly between 20 and 50, and above 50. Check equality in the node before descending. Here keys are distinct and records can reside in internal nodes."),
            ("Minimum degree convention", "For a B-tree of minimum degree t ≥ 2, each non-root node holds t−1 to 2t−1 keys. An internal non-root therefore has t to 2t children. A nonempty root may have just one key, and an internal root has at least two children. All leaves are at the same depth."),
            ("Split before descending", "When the chosen child contains 2t−1 keys, move its median to the nonfull parent. Leave t−1 keys in each half and, for an internal child, t child pointers in each half. Compare the target with the promoted key to choose the next half. Splitting a full root creates a new root and increases every leaf depth by one."),
            ("The cost is measured in pages", "Within a node use a short scan or binary search to find the first key at least as large as the target. The C example returns that slot, possibly n. Insert into a nonfull leaf by shifting larger keys right. Search and insertion use O(logₜ n) page visits for n large, with O(t) local moves per split. An AVL tree usually makes more levels with smaller nodes."),
        ],
        """#include <stddef.h>

// k contains n sorted keys. Return a key slot or child index.
size_t lower_slot(const int k[], size_t n, int x) {
    size_t lo = 0, hi = n;
    while (lo < hi) {
        size_t mid = lo + (hi - lo) / 2;
        if (k[mid] < x) lo = mid + 1;
        else hi = mid;
    }
    return lo;
}
// Read k[i] only after checking i < n.""",
        ("Insert 10, 20, 5, 6, 12, 30, 7 and 17 into a B-tree with minimum degree 2. Use top-down splitting.", [
            "Each node holds at most three keys. The first three insertions make the full leaf [5, 10, 20]. Split the root before inserting 6. Promote 10 and insert 6 into the left child [5, 6].",
            "Keys 12 and 30 enter the right leaf, making [12, 20, 30]. Insert 7 into the left leaf to obtain [5, 6, 7].",
            "For 17 the chosen right leaf is full. Promote its median 20 into the root, leaving [12] and [30]. Since 10 < 17 < 20, insert into [12].",
            "The final root is [10, 20]. The three leaves are [5, 6, 7], [12, 17] and [30]. They occupy the same depth and obey their inherited ranges.",
        ]),
        ("Each cell is a page. The root comes first, then its children from left to right.", [
            (["5 10 20"], [0], "With t = 2 the original root is full."),
            (["10", "5", "20"], [0], "Promote the middle key 10 into a new root."),
            (["10", "5 6", "20"], [1], "The incoming 6 belongs in the left leaf."),
            (["10", "5 6 7", "12 20 30"], [1, 2], "After adding 12, 30 and 7 both children are full. The root still has room."),
            (["10 20", "5 6 7", "12", "30"], [0, 2, 3], "Before inserting 17, split the right page and promote 20."),
            (["10 20", "5 6 7", "12 17", "30"], [2], "Descend into the middle interval. The leaf has room for 17."),
        ]),
        [
            ("A non-root internal node has minimum degree 4. What are its permitted key and child counts?", "It holds 3 to 7 keys. The number of children is one more than the number of keys, hence 4 to 8."),
            ("For node [8, 12, 29], where do searches for 12, 17 and 40 go?", "The first succeeds at key slot 1. For 17 the first greater key is 29 at slot 2, so descend into child 2. For 40 descend into child 3 after the final key."),
            ("Split the full internal node [3, 6, 9, 12, 15] for t = 3. How are its six child pointers redistributed?", "Promote 9. The left page keeps 3 and 6 with the first three children. The right page keeps 12 and 15 with the last three. Both pages meet the two-key minimum and preserve the intervals on their respective sides of 9."),
        ],
    ),
    L(
        "B-tree deletion and page access",
        "Deleting a record from a minimally occupied page can leave too few keys. A top-down deletion prepares a child before entering it, so the eventual removal has enough room to preserve the minimum.",
        [
            ("Descend with a spare key", "For minimum degree t, make the child hold at least t keys before descending. If the child has only t−1 keys, first look for an adjacent sibling with at least t. A leaf with a spare key can then lose one and still meet the lower bound."),
            ("Borrow through the parent", "To borrow from the left, move the separating parent key into the front of the deficient child and lift the left sibling’s largest key into the parent. For internal pages, transfer the sibling’s rightmost child pointer too. Borrowing from the right uses the mirror operation. Moving a sibling key directly across the separator would break the ranges."),
            ("Merge when neither side can lend", "Combine two minimum siblings and their parent separator. The merged page has (t−1) + 1 + (t−1) = 2t−1 keys, exactly the maximum. Remove the extra pointer from the parent. If an internal root becomes empty, its sole child becomes the new root. An empty leaf root represents an empty tree."),
            ("Delete a key in an internal node", "If its left child has at least t keys, replace the target with its predecessor and recursively remove that predecessor. Otherwise use the successor when the right child has at least t keys. If both have t−1 keys, merge around the target and delete it in the merged page. Each level touches a bounded number of pages, so the path requires O(logₜ n) page operations."),
        ],
        """// First decision before entering a non-root child.
// The caller uses 0 for a missing sibling and t >= 2.
#include <stddef.h>
enum Step { GO, BORROW_LEFT, BORROW_RIGHT, MERGE };

enum Step prepare(size_t t, size_t child_keys,
                  size_t left_keys, size_t right_keys) {
    if (child_keys >= t) return GO;
    if (left_keys >= t) return BORROW_LEFT;
    if (right_keys >= t) return BORROW_RIGHT;
    return MERGE;
}""",
        ("For t = 2 the root is [20]. Its leaves are [5, 10] and [25]. Delete 25, then 5. Show why the second deletion reduces the height.", [
            "The target leaf [25] has one key. Its left sibling has two, so borrow through the parent. Move 20 down into the right leaf and raise 10 to the root.",
            "Remove 25 from [20, 25]. The root is now [10] with leaves [5] and [20]. Both children meet the minimum exactly.",
            "Before descending for 5, neither leaf can lend. Merge [5], separator 10 and [20] to form [5, 10, 20]. The old root now has no keys.",
            "Promote the merged page to root and remove 5. The final leaf root [10, 20] has height zero, one less than before.",
        ]),
        ("Track the parent separator during a borrow followed by a merge.", [
            (["root 20", "5 10", "25"], [2], "To delete 25, first strengthen the one-key right page."),
            (["root 10", "5", "20 25"], [0, 1, 2], "The old separator moves right. The largest key on the left moves up."),
            (["root 10", "5", "20"], [2], "Remove 25. Both non-root pages still contain one key."),
            (["root 10", "5", "20"], [1, 2], "For the next deletion, neither child can lend a key."),
            (["5 10 20"], [0], "Merge the children with separator 10 and discard the empty parent."),
            (["10 20"], [0], "Delete 5 from the new leaf root. Searches now require just one page."),
        ]),
        [
            ("With t = 3, can a sibling with two keys lend one?", "No. Its minimum occupancy is t−1 = 2. It needs at least three keys to lend one."),
            ("For t = 2 a root [15] has leaves [8] and [18, 21]. Delete 8 by borrowing from the right.", "Move 15 down to obtain [8, 15], raise 18 and leave [21] on the right. Then remove 8. The root is [18] with children [15] and [21]."),
            ("A B-tree of height 3 has its root cached. Assuming one page per node and no other cache hits, how many disk reads does a search reaching a leaf require? Why can deletion require more?", "The path visits four pages including the root, so three reads remain. A deletion may also inspect adjacent siblings to borrow or merge and later write modified pages. Height alone does not give the complete I/O count for an update."),
        ],
    ),
    L(
        "Binary heaps and heapsort",
        "A leaderboard needs quick access to its largest score. A complete binary tree stores the winner at its root and fits compactly in an array. Repeatedly moving that winner to the end also sorts the array.",
        [
            ("Shape and order", "A binary heap is complete. In a max-heap, every parent is at least as large as either child. A min-heap reverses the inequality. In zero-based storage the children of i are 2i+1 and 2i+2 when within bounds. For i > 0 the parent is ⌊(i−1)/2⌋. Siblings can be in either order, so arbitrary search can require Θ(n) time."),
            ("Restore one path", "For insertion append at the next free slot and sift up while the item outranks its parent. For extract-max save the root, move the last live item to index 0, shrink the heap, then sift down through the larger child. Each operation takes O(log n) time. Peek needs Θ(1). Check capacity before insertion and emptiness before extraction."),
            ("Build bottom up", "Leaves already satisfy heap order. Begin at the last internal node, index ⌊n/2⌋−1, and sift down toward the root in decreasing index order. Most nodes are near the leaves. At most n/2ʲ nodes can descend j or more edges, so the total downward work is bounded by n/2 + n/4 + … < n. Building the heap takes Θ(n) time."),
            ("Separate the sorted suffix", "Swap the maximum into the last live slot, reduce the heap size by one and repair the root. The suffix now contains the largest items in ascending order and is never touched by later repairs. Heapsort has Θ(n log n) worst-case time, uses O(1) auxiliary space with iterative sifting and can reorder equal keys."),
        ],
        """#include <stddef.h>
static void swap(int *x, int *y) {
    int t = *x; *x = *y; *y = t;
}

void down(int a[], size_t n, size_t i) {
    while (i < n / 2) {
        size_t c = 2 * i + 1;
        if (c + 1 < n && a[c + 1] > a[c]) ++c;
        if (a[i] >= a[c]) break;
        swap(&a[i], &a[c]);
        i = c;
    }
}

void heapsort(int a[], size_t n) {
    for (size_t i = n / 2; i > 0; --i)
        down(a, n, i - 1);
    while (n > 1) {
        swap(&a[0], &a[--n]);
        down(a, n, 0);
    }
}""",
        ("Build a max-heap from [4, 10, 3, 5, 1] and perform the first two heapsort removals.", [
            "The last internal index is 1. Value 10 already dominates 5 and 1. At index 0 exchange 4 with 10, then exchange 4 with the larger child 5. The heap is [10, 5, 3, 4, 1].",
            "Exchange the root with the last item. Set 10 aside. Sift 1 through 5 and then 4 to obtain the active prefix [5, 4, 3, 1].",
            "Exchange 5 with 1 and reduce the active count to three. Sift 1 below 4. The array is [4, 1, 3 | 5, 10], with the bar separating the sorted suffix.",
            "The remaining removals place 4 and then 3 into the suffix. The final array is [1, 3, 4, 5, 10].",
        ]),
        ("Build and shrink a max-heap. A check mark identifies a final sorted position.", [
            (["4", "10", "3", "5", "1"], [1, 3, 4], "Check index 1 first. Both children already lie below 10 in value."),
            (["10", "4", "3", "5", "1"], [0, 1], "At the root swap 4 with the larger child 10."),
            (["10", "5", "3", "4", "1"], [1, 3], "Continue down one level. The complete array is now a max-heap."),
            (["1", "5", "3", "4", "10✓"], [0, 4], "Move 10 to its final slot. Only the first four cells remain active."),
            (["5", "4", "3", "1", "10✓"], [0, 1, 3], "Sift 1 down through 5 and 4."),
            (["4", "1", "3", "5✓", "10✓"], [0, 3], "Extract 5 into the suffix and restore the three-item heap."),
            (["3", "1", "4✓", "5✓", "10✓"], [0, 2], "Move 4 to index 2. The remaining two cells already satisfy heap order."),
            (["1✓", "3✓", "4✓", "5✓", "10✓"], [0, 1], "The final exchange leaves one live item. All positions are sorted."),
        ]),
        [
            ("In a zero-based heap of length 12, which indices contain the parent and children of index 5?", "The parent is ⌊4/2⌋ = 2. The left child is 11. The right candidate is 12, which equals the length and is outside the array."),
            ("Insert 12 into the max-heap [9, 6, 7, 1, 3]. Give the final array.", "Append 12 at index 5. Its parent is 7 at index 2. Exchange them, then exchange 12 with 9 at the root. The final heap is [12, 6, 9, 1, 3, 7]."),
            ("Why must a max-heap sift follow the larger child? Trace a parent 2 with children 8 and 5.", "Swapping with 5 would leave parent 5 below its child 8. Swapping with 8 instead leaves the new parent at least as large as both children. Only the subtree receiving 2 may still need repair."),
        ],
    ),
]
