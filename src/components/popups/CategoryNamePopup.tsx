import { Button, Form, Input, type InputRef, Modal } from "antd";
import classNames from "classnames";
import * as React from "react";
import { styled } from "styled-components";
import type { LocalizeFunction } from "../../localization/Localization";
import { validateCategoryName } from "../../utilities/app/CustomCategories";
import type { CustomCategory } from "../../utilities/app/Settings";
import type { CommonProps } from "../Types";

/**
 * The props for the {@link CategoryNamePopup} component.
 */
type CategoryNamePopupProps = {
    /** A value indicating whether this popup is visible. */
    visible: boolean;
    /** The popup title. */
    title: string;
    /** The name shown when the popup opens. */
    initialName: string;
    /** The existing custom categories, used to reject duplicate names. */
    categories: CustomCategory[];
    /** The category being renamed, if any; its current name is allowed. */
    categoryId?: string;
    /** Called with the trimmed, valid name when the user accepts it. */
    onOk: (name: string) => void;
    /** Called when the popup is closed without a name. */
    onCancel: () => void;
    translate: LocalizeFunction;
} & CommonProps;

/**
 * A popup asking for a custom category name, used when creating and renaming a category.
 * @param param0 The component props: {@link CategoryNamePopupProps}.
 * @returns A component.
 */
const CategoryNamePopupComponent = ({
    className, //
    visible,
    title,
    initialName,
    categories,
    categoryId,
    onOk,
    onCancel,
    translate,
}: CategoryNamePopupProps) => {
    const [name, setName] = React.useState(initialName);
    const [touched, setTouched] = React.useState(false);
    const inputRef = React.useRef<InputRef>(null);

    React.useEffect(() => {
        if (visible) {
            setName(initialName);
            setTouched(false);
        }
    }, [initialName, visible]);

    const error = validateCategoryName(name, categories, categoryId);
    const errorText =
        error === "duplicate"
            ? translate("categoryNameExists")
            : error === "empty" && touched
              ? translate("categoryNameEmpty")
              : undefined;

    const accept = React.useCallback(() => {
        setTouched(true);
        if (error === null) {
            onOk(name.trim());
        }
    }, [error, name, onOk]);

    const onChange = React.useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        setName(e.target.value);
        setTouched(true);
    }, []);

    const afterOpenChange = React.useCallback((open: boolean) => {
        if (open) {
            inputRef.current?.focus({ cursor: "all" });
        }
    }, []);

    return (
        <Modal //
            title={title}
            open={visible}
            centered
            width={420}
            onCancel={onCancel}
            afterOpenChange={afterOpenChange}
            destroyOnHidden
            footer={null}
        >
            <div className={classNames(CategoryNamePopup.name, className)}>
                <Form layout="vertical" onFinish={accept}>
                    <Form.Item
                        label={translate("categoryName")}
                        validateStatus={errorText === undefined ? undefined : "error"}
                        help={errorText}
                    >
                        <Input ref={inputRef} value={name} onChange={onChange} maxLength={60} />
                    </Form.Item>
                    <div className="CategoryNamePopup-buttons">
                        <Button type="primary" htmlType="submit" disabled={error !== null}>
                            {translate("ok")}
                        </Button>
                        <Button onClick={onCancel}>{translate("cancel")}</Button>
                    </div>
                </Form>
            </div>
        </Modal>
    );
};

const CategoryNamePopup = styled(CategoryNamePopupComponent)`
    .CategoryNamePopup-buttons {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
    }
`;

export { CategoryNamePopup };
